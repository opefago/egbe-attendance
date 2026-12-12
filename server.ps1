param(
  [switch]$SelfTest
)

$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem

$script:Root = $PSScriptRoot
$script:SourcePath = Join-Path $script:Root "data\source.xlsx"
$script:AttendancePath = Join-Path $script:Root "data\attendance.xlsx"
$script:Roster = @()

function Get-ZipEntryText([string]$ZipPath, [string]$Name) {
  $zip = [System.IO.Compression.ZipFile]::OpenRead($ZipPath)
  try {
    $entry = $zip.GetEntry($Name)
    if (-not $entry) { return $null }
    $reader = New-Object System.IO.StreamReader($entry.Open(), [System.Text.Encoding]::UTF8, $true)
    try { return $reader.ReadToEnd() }
    finally { $reader.Dispose() }
  }
  finally { $zip.Dispose() }
}

function Import-SharedStrings([string]$ZipPath) {
  $xml = Get-ZipEntryText $ZipPath "xl/sharedStrings.xml"
  if (-not $xml) { return @() }
  $doc = New-Object System.Xml.XmlDocument
  $doc.LoadXml($xml)
  $ns = New-Object System.Xml.XmlNamespaceManager($doc.NameTable)
  $ns.AddNamespace("x", "http://schemas.openxmlformats.org/spreadsheetml/2006/main")
  $values = New-Object System.Collections.Generic.List[string]
  foreach ($item in $doc.SelectNodes("//x:si", $ns)) {
    $parts = foreach ($node in $item.SelectNodes(".//x:t", $ns)) { $node.InnerText }
    [void]$values.Add([string]($parts -join ""))
  }
  return @($values.ToArray())
}

function Read-Cell($Cell, $Ns, $Shared) {
  $kind = $Cell.GetAttribute("t")
  if ($kind -eq "inlineStr") {
    $parts = foreach ($node in $Cell.SelectNodes(".//x:t", $Ns)) { $node.InnerText }
    return @{ t = $kind; raw = ""; text = [string]($parts -join "") }
  }
  $valueNode = $Cell.SelectSingleNode("x:v", $Ns)
  $raw = if ($valueNode) { $valueNode.InnerText } else { "" }
  $text = [string]$raw
  if ($kind -eq "s") {
    $index = 0
    if ([int]::TryParse($raw, [ref]$index) -and $index -ge 0 -and $index -lt @($Shared).Count) {
      $text = [string]$Shared[$index]
    } else {
      $text = ""
    }
  }
  return @{ t = $kind; raw = [string]$raw; text = $text }
}

function Import-Roster([string]$ZipPath) {
  $xml = Get-ZipEntryText $ZipPath "xl/worksheets/sheet1.xml"
  if (-not $xml) { throw "The workbook is missing its first sheet." }
  $shared = Import-SharedStrings $ZipPath
  $doc = New-Object System.Xml.XmlDocument
  $doc.LoadXml($xml)
  $ns = New-Object System.Xml.XmlNamespaceManager($doc.NameTable)
  $ns.AddNamespace("x", "http://schemas.openxmlformats.org/spreadsheetml/2006/main")
  $guests = New-Object System.Collections.Generic.List[object]
  foreach ($rowNode in $doc.SelectNodes("//x:sheetData/x:row", $ns)) {
    $rowNumber = 0
    if (-not [int]::TryParse($rowNode.GetAttribute("r"), [ref]$rowNumber) -or $rowNumber -lt 2) { continue }
    $cells = @{}
    foreach ($cell in $rowNode.SelectNodes("x:c", $ns)) {
      $ref = $cell.GetAttribute("r")
      $column = ($ref -replace "[0-9]", "")
      $cells[$column] = Read-Cell $cell $ns $shared
    }
    if (-not $cells.ContainsKey("A") -or [string]::IsNullOrWhiteSpace($cells["A"].text)) { continue }
    $tableNumber = 0
    if ($cells.ContainsKey("E")) { [void][int]::TryParse($cells["E"].text, [ref]$tableNumber) }
    $checked = $false
    if ($cells.ContainsKey("F")) {
      $flag = $cells["F"]
      if ($flag.t -eq "b") { $checked = $flag.raw -eq "1" }
      else { $checked = @("1", "TRUE", "true", "True") -contains $flag.text }
    }
    [void]$guests.Add([pscustomobject]@{
      row = $rowNumber
      firstName = [string]$cells["A"].text
      lastName = $(if ($cells.ContainsKey("B")) { [string]$cells["B"].text } else { "" })
      email = $(if ($cells.ContainsKey("C")) { [string]$cells["C"].text } else { "" })
      tableName = $(if ($cells.ContainsKey("D") -and $cells["D"].text) { [string]$cells["D"].text } else { "Table $tableNumber" })
      tableNumber = $tableNumber
      checked = [bool]$checked
    })
  }
  return @($guests.ToArray())
}

function Set-CheckedXml([string]$Xml, [int]$Row, [bool]$Checked) {
  $digit = if ($Checked) { "1" } else { "0" }
  $pattern = "<x:c r=`"F$Row`"[^>]*/>|<x:c r=`"F$Row`".*?</x:c>"
  $regex = New-Object System.Text.RegularExpressions.Regex($pattern, [System.Text.RegularExpressions.RegexOptions]::Singleline)
  $match = $regex.Match($Xml)
  if (-not $match.Success) { throw "No CHECKED cell for row $Row." }
  $style = "2"
  $styleMatch = [regex]::Match($match.Value, 's="(\d+)"')
  if ($styleMatch.Success) { $style = $styleMatch.Groups[1].Value }
  $newCell = "<x:c r=`"F$Row`" s=`"$style`" t=`"b`"><x:v>$digit</x:v></x:c>"
  return $regex.Replace($Xml, $newCell, 1)
}

function Update-CheckedCell([string]$ZipPath, [int]$Row, [bool]$Checked) {
  $temp = "$ZipPath.writing"
  if (Test-Path -LiteralPath $temp) { Remove-Item -LiteralPath $temp -Force }
  $source = $null
  $dest = $null
  try {
    $source = [System.IO.Compression.ZipFile]::OpenRead($ZipPath)
    $dest = [System.IO.Compression.ZipFile]::Open($temp, [System.IO.Compression.ZipArchiveMode]::Create)
    $found = $false
    foreach ($entry in $source.Entries) {
      $created = $dest.CreateEntry($entry.FullName, [System.IO.Compression.CompressionLevel]::Optimal)
      if ($entry.FullName.EndsWith("/")) { continue }
      if ($entry.FullName -eq "xl/worksheets/sheet1.xml") {
        $found = $true
        $reader = New-Object System.IO.StreamReader($entry.Open(), [System.Text.Encoding]::UTF8, $true)
        $xml = $reader.ReadToEnd()
        $reader.Dispose()
        $xml = Set-CheckedXml $xml $Row $Checked
        $utf8 = New-Object System.Text.UTF8Encoding $false
        $writer = New-Object System.IO.StreamWriter($created.Open(), $utf8)
        $writer.Write($xml)
        $writer.Dispose()
      }
      else {
        $inputStream = $entry.Open()
        $outputStream = $created.Open()
        try { $inputStream.CopyTo($outputStream) }
        finally {
          $outputStream.Dispose()
          $inputStream.Dispose()
        }
      }
    }
    if (-not $found) { throw "The workbook is missing sheet1." }
  }
  catch {
    if ($dest) { $dest.Dispose(); $dest = $null }
    if ($source) { $source.Dispose(); $source = $null }
    if (Test-Path -LiteralPath $temp) { Remove-Item -LiteralPath $temp -Force -ErrorAction SilentlyContinue }
    throw
  }
  finally {
    if ($dest) { $dest.Dispose() }
    if ($source) { $source.Dispose() }
  }

  $backup = "$ZipPath.bak"
  Move-Item -LiteralPath $ZipPath $backup -Force
  try {
    Move-Item -LiteralPath $temp $ZipPath -Force
  }
  catch {
    if (Test-Path -LiteralPath $backup) { Move-Item -LiteralPath $backup $ZipPath -Force }
    throw
  }
  if (Test-Path -LiteralPath $backup) { Remove-Item -LiteralPath $backup -Force }
}

function New-RosterPayload {
  $everyone = @($script:Roster)
  $checkedIn = @($everyone | Where-Object { $_.checked -eq $true }).Count
  return [ordered]@{
    sheet = "data/attendance.xlsx"
    updatedAt = (Get-Date).ToUniversalTime().ToString("o")
    total = $everyone.Count
    checkedIn = $checkedIn
    guests = $everyone
  }
}

function Export-Snapshot {
  $json = (New-RosterPayload) | ConvertTo-Json -Depth 6
  $path = Join-Path $script:Root "data\roster.json"
  $utf8 = New-Object System.Text.UTF8Encoding $false
  [System.IO.File]::WriteAllText($path, $json, $utf8)
}

function Load-Roster {
  $script:Roster = @(Import-Roster $script:AttendancePath)
  Export-Snapshot
}

function Send-Bytes($Response, [byte[]]$Bytes, [string]$ContentType, [int]$Code) {
  $Response.StatusCode = $Code
  if ($ContentType) { $Response.ContentType = $ContentType }
  $Response.Headers["Cache-Control"] = "no-store"
  $Response.Headers["X-Content-Type-Options"] = "nosniff"
  $Response.ContentLength64 = $Bytes.LongLength
  if ($Bytes.Length -gt 0) {
    $Response.OutputStream.Write($Bytes, 0, $Bytes.Length)
  }
  $Response.Close()
}

function Send-Text($Response, [int]$Code, [string]$Text, [string]$ContentType) {
  Send-Bytes $Response ([System.Text.Encoding]::UTF8.GetBytes($Text)) $ContentType $Code
}

function Send-Json($Response, $Object, [int]$Code) {
  $json = $Object | ConvertTo-Json -Depth 6
  Send-Bytes $Response ([System.Text.Encoding]::UTF8.GetBytes($json)) "application/json; charset=utf-8" $Code
}

function Get-ContentType([string]$Path) {
  switch ([System.IO.Path]::GetExtension($Path).ToLowerInvariant()) {
    ".html" { "text/html; charset=utf-8" }
    ".css" { "text/css; charset=utf-8" }
    ".js" { "text/javascript; charset=utf-8" }
    ".json" { "application/json; charset=utf-8" }
    ".xlsx" { "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }
    ".svg" { "image/svg+xml" }
    ".png" { "image/png" }
    default { "application/octet-stream" }
  }
}

function Handle-Checkin($Request, $Response) {
  $reader = New-Object System.IO.StreamReader($Request.InputStream, [System.Text.Encoding]::UTF8)
  try { $raw = $reader.ReadToEnd() }
  finally { $reader.Dispose() }
  if ([string]::IsNullOrWhiteSpace($raw)) {
    Send-Json $Response @{ error = "Missing JSON body." } 400
    return
  }
  $payload = $raw | ConvertFrom-Json
  $row = 0
  if (-not [int]::TryParse([string]$payload.row, [ref]$row)) {
    Send-Json $Response @{ error = "A guest row is required." } 400
    return
  }
  if ($null -eq $payload.checked) {
    Send-Json $Response @{ error = "Checked is required." } 400
    return
  }
  $checked = [System.Convert]::ToBoolean($payload.checked)
  $guest = @($script:Roster) | Where-Object { $_.row -eq $row } | Select-Object -First 1
  if (-not $guest) {
    Send-Json $Response @{ error = "That guest is not on the sheet." } 404
    return
  }
  try {
    Update-CheckedCell $script:AttendancePath $row $checked
  }
  catch {
    $message = $_.Exception.Message
    if ($message -notlike "No CHECKED*") {
      $message = "The sheet did not update. If it is open in Excel, close it and try again."
    }
    Send-Json $Response @{ error = $message } 500
    return
  }
  $guest.checked = $checked
  Export-Snapshot
  $verb = if ($checked) { "Checked in" } else { "Cleared" }
  Write-Host "$verb $($guest.firstName) $($guest.lastName) ($($guest.tableName))"
  Send-Json $Response @{
    guest = $guest
    checkedIn = @(@($script:Roster) | Where-Object { $_.checked -eq $true }).Count
    total = @($script:Roster).Count
  } 200
}

function Handle-Request($Context) {
  $request = $Context.Request
  $response = $Context.Response
  $path = $request.Url.LocalPath
  Write-Host ("{0}  {1} {2}" -f (Get-Date -Format "HH:mm:ss"), $request.HttpMethod, $path)

  if ($path -eq "/favicon.ico") {
    Send-Bytes $response ([byte[]]@()) "image/x-icon" 204
    return
  }
  if ($path -eq "/api/roster" -and $request.HttpMethod -eq "GET") {
    Send-Json $response (New-RosterPayload) 200
    return
  }
  if ($path -eq "/api/checkin" -and $request.HttpMethod -eq "POST") {
    Handle-Checkin $request $response
    return
  }
  if ($request.HttpMethod -ne "GET" -and $request.HttpMethod -ne "HEAD") {
    Send-Text $response 405 "Method not allowed" "text/plain; charset=utf-8"
    return
  }

  $relative = [System.Uri]::UnescapeDataString($path.TrimStart("/"))
  if ([string]::IsNullOrWhiteSpace($relative)) { $relative = "index.html" }
  $relative = $relative.Replace("/", [System.IO.Path]::DirectorySeparatorChar)
  $root = [System.IO.Path]::GetFullPath($script:Root)
  if (-not $root.EndsWith([System.IO.Path]::DirectorySeparatorChar)) {
    $root = $root + [System.IO.Path]::DirectorySeparatorChar
  }
  $full = [System.IO.Path]::GetFullPath((Join-Path $script:Root $relative))
  if (-not $full.StartsWith($root, [System.StringComparison]::OrdinalIgnoreCase)) {
    Send-Text $response 403 "Forbidden" "text/plain; charset=utf-8"
    return
  }
  $extension = [System.IO.Path]::GetExtension($full).ToLowerInvariant()
  $allowed = @(".html", ".css", ".js", ".json", ".xlsx", ".svg", ".png", ".txt")
  if ($allowed -notcontains $extension -or -not (Test-Path -LiteralPath $full -PathType Leaf)) {
    Send-Text $response 404 "Not found" "text/plain; charset=utf-8"
    return
  }
  $bytes = [System.IO.File]::ReadAllBytes($full)
  Send-Bytes $response $bytes (Get-ContentType $full) 200
}

function New-Listener {
  for ($port = 8787; $port -le 8795; $port++) {
    $listener = New-Object System.Net.HttpListener
    $prefix = "http://localhost:$port/"
    $listener.Prefixes.Add($prefix) | Out-Null
    try {
      $listener.Start()
      return @{ Listener = $listener; Prefix = $prefix; Port = $port }
    }
    catch {
      $listener.Close()
    }
  }
  throw "Could not listen on ports 8787-8795."
}

function Invoke-SelfTest {
  if (@($script:Roster).Count -ne 32) { throw "Expected 32 guests, found $(@($script:Roster).Count)." }
  $first = @($script:Roster) | Where-Object { $_.row -eq 2 } | Select-Object -First 1
  if ($first.firstName -ne "Amara" -or $first.lastName -ne "Okafor" -or $first.tableNumber -ne 1 -or $first.checked) {
    throw "Row 2 did not match the dummy sheet."
  }
  Update-CheckedCell $script:AttendancePath 2 $true
  $after = @(Import-Roster $script:AttendancePath)
  $row = $after | Where-Object { $_.row -eq 2 } | Select-Object -First 1
  if ($after.Count -ne 32 -or -not $row.checked -or $row.firstName -ne "Amara") {
    throw "Check-in did not persist in the workbook."
  }
  Update-CheckedCell $script:AttendancePath 2 $false
  $restored = @(Import-Roster $script:AttendancePath)
  $row = $restored | Where-Object { $_.row -eq 2 } | Select-Object -First 1
  if ($restored.Count -ne 32 -or $row.checked) { throw "Undo did not persist in the workbook." }
  Load-Roster
  Write-Host "SELFTEST OK $(@($script:Roster).Count) guests"
}

if (-not (Test-Path -LiteralPath $script:AttendancePath)) {
  if (-not (Test-Path -LiteralPath $script:SourcePath)) { throw "Missing data\source.xlsx" }
  Copy-Item -LiteralPath $script:SourcePath -Destination $script:AttendancePath
}

Load-Roster

if ($SelfTest) {
  Invoke-SelfTest
  exit 0
}

$http = New-Listener
Write-Host "LISTENING $($http.Prefix)"
Write-Host "Sheet $($script:AttendancePath)"
try {
  while ($http.Listener.IsListening) {
    $context = $http.Listener.GetContext()
    try {
      Handle-Request $context
    }
    catch {
      Write-Host ("ERR " + $_.Exception.Message)
      try { Send-Text $context.Response 500 $_.Exception.Message "text/plain; charset=utf-8" } catch {}
    }
  }
}
finally {
  $http.Listener.Stop()
  $http.Listener.Close()
}
