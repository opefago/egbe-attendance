import { createHmac, timingSafeEqual, randomBytes } from "node:crypto"
import { createReadStream, existsSync } from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { google } from "googleapis"
import dotenv from "dotenv"

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(__dirname, "..")

if (!process.env.VERCEL) {
  dotenv.config({ path: path.join(root, ".env") })
}

const SHEETS_ID = process.env.GOOGLE_SHEETS_ID || "1e4ANYWBZH4xekTSHdimOwtyyzkJxPNFNG5iVtNLUwwY"
const SHEET_GID = Number(process.env.GOOGLE_SHEET_GID || 1540494797)
const ALLOWLIST_SHEETS_ID =
  process.env.ALLOWLIST_SHEETS_ID || "1T801jrVnY5VKgB0_ECH12L5zioxSQ-M6Iu02lnwNUhw"
const ALLOWLIST_SHEET_GID = Number(process.env.ALLOWLIST_SHEET_GID || 0)
const CREDENTIALS_PATH = resolveCredentialsPath()
const SESSION_SECRET = process.env.SESSION_SECRET || randomBytes(24).toString("hex")
const SESSION_TTL_MS = Number(process.env.SESSION_TTL_HOURS || 720) * 60 * 60 * 1000

if (process.env.VERCEL && !process.env.SESSION_SECRET) {
  console.warn(
    "SESSION_SECRET is not set. Sessions will break across cold starts — set it in Vercel env vars.",
  )
}

let attendanceTitle = null
let allowlistTitle = null
let sheetsClient = null
let attendanceHeadersReady = false

function resolveCredentialsPath() {
  const fromEnv = process.env.GOOGLE_APPLICATION_CREDENTIALS
  if (fromEnv) {
    return path.isAbsolute(fromEnv) ? fromEnv : path.resolve(root, fromEnv)
  }
  return path.join(root, "credentials", "service-account.json")
}

function hasCredentials() {
  if (process.env.GOOGLE_SERVICE_ACCOUNT_JSON?.trim()) return true
  return existsSync(CREDENTIALS_PATH)
}

function sendJson(res, status, body) {
  const payload = JSON.stringify(body)
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Content-Length": Buffer.byteLength(payload),
  })
  res.end(payload)
}

function sendText(res, status, text, contentType = "text/plain; charset=utf-8") {
  res.writeHead(status, {
    "Content-Type": contentType,
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Content-Length": Buffer.byteLength(text),
  })
  res.end(text)
}

function contentTypeFor(filePath) {
  switch (path.extname(filePath).toLowerCase()) {
    case ".html":
      return "text/html; charset=utf-8"
    case ".css":
      return "text/css; charset=utf-8"
    case ".js":
      return "text/javascript; charset=utf-8"
    case ".json":
      return "application/json; charset=utf-8"
    case ".xlsx":
      return "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    case ".svg":
      return "image/svg+xml"
    case ".png":
      return "image/png"
    default:
      return "application/octet-stream"
  }
}

function parseChecked(value) {
  if (typeof value === "boolean") return value
  const text = String(value ?? "")
    .trim()
    .toUpperCase()
  return text === "TRUE" || text === "1" || text === "YES" || text === "Y"
}

function escapeSheetTitle(title) {
  return `'${String(title).replace(/'/g, "''")}'`
}

function normalizePrivilege(value) {
  const text = String(value ?? "")
    .trim()
    .toLowerCase()
  if (text === "admin" || text === "administrator") return "admin"
  if (text === "staff" || text === "usher" || text === "user") return "staff"
  return null
}

function signToken({ role, name }) {
  const exp = Date.now() + SESSION_TTL_MS
  const payload = Buffer.from(JSON.stringify({ role, name, exp }), "utf8").toString("base64url")
  const sig = createHmac("sha256", SESSION_SECRET).update(payload).digest("base64url")
  return `${payload}.${sig}`
}

function verifyToken(token) {
  if (!token || typeof token !== "string" || !token.includes(".")) return null
  const [payload, sig] = token.split(".")
  if (!payload || !sig) return null
  const expected = createHmac("sha256", SESSION_SECRET).update(payload).digest("base64url")
  const a = Buffer.from(sig)
  const b = Buffer.from(expected)
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"))
    if (!data?.role || !data?.name || !data?.exp || Date.now() > Number(data.exp)) return null
    if (data.role !== "admin" && data.role !== "staff") return null
    return { role: data.role, name: String(data.name), exp: Number(data.exp) }
  } catch {
    return null
  }
}

function getBearerSession(req) {
  const header = req.headers.authorization || ""
  const match = /^Bearer\s+(.+)$/i.exec(header)
  if (!match) return null
  return verifyToken(match[1].trim())
}

function requireAuth(req, res, roles = ["admin", "staff"]) {
  const session = getBearerSession(req)
  if (!session || !roles.includes(session.role)) {
    sendJson(res, 401, { error: "Sign in with a valid PIN to continue." })
    return null
  }
  return session
}

function loadServiceAccountCredentials() {
  const raw = process.env.GOOGLE_SERVICE_ACCOUNT_JSON?.trim()
  if (raw) {
    try {
      return JSON.parse(raw)
    } catch {
      throw new Error(
        "GOOGLE_SERVICE_ACCOUNT_JSON is set but is not valid JSON. Paste the full service-account key as a single-line JSON string.",
      )
    }
  }
  if (!existsSync(CREDENTIALS_PATH)) {
    throw new Error(
      `Missing Google credentials. Set GOOGLE_SERVICE_ACCOUNT_JSON, or place a key at ${CREDENTIALS_PATH} / GOOGLE_APPLICATION_CREDENTIALS.`,
    )
  }
  return null
}

async function getSheets() {
  if (sheetsClient) return sheetsClient
  const credentials = loadServiceAccountCredentials()
  const auth = new google.auth.GoogleAuth({
    ...(credentials ? { credentials } : { keyFile: CREDENTIALS_PATH }),
    scopes: ["https://www.googleapis.com/auth/spreadsheets"],
  })
  sheetsClient = google.sheets({ version: "v4", auth })
  return sheetsClient
}

async function resolveTitle(spreadsheetId, gid, cacheKey) {
  if (cacheKey === "attendance" && attendanceTitle) return attendanceTitle
  if (cacheKey === "allowlist" && allowlistTitle) return allowlistTitle
  const sheets = await getSheets()
  const meta = await sheets.spreadsheets.get({
    spreadsheetId,
    fields: "sheets.properties(sheetId,title)",
  })
  const match = (meta.data.sheets || []).find((item) => item.properties?.sheetId === gid)
  if (!match?.properties?.title) {
    throw new Error(`No sheet tab found for gid ${gid}.`)
  }
  if (cacheKey === "attendance") attendanceTitle = match.properties.title
  else allowlistTitle = match.properties.title
  return match.properties.title
}

function parseAudit(raw) {
  const text = String(raw ?? "").trim()
  if (!text) return []
  const events = []
  for (const line of text.split(/\r?\n/)) {
    const [at = "", actionRaw = "", ...byParts] = line.split("|")
    const action = String(actionRaw).trim().toLowerCase()
    const by = byParts.join("|").trim()
    if ((action !== "checkin" && action !== "undo") || !by) continue
    events.push({ at: String(at).trim(), action, by })
  }
  return events
}

function serializeAudit(events) {
  return (events || []).map((event) => `${event.at}|${event.action}|${event.by}`).join("\n")
}

async function ensureAttendanceHeaders() {
  if (attendanceHeadersReady) return
  const sheets = await getSheets()
  const title = await resolveTitle(SHEETS_ID, SHEET_GID, "attendance")
  const result = await sheets.spreadsheets.values.get({
    spreadsheetId: SHEETS_ID,
    range: `${escapeSheetTitle(title)}!A1:H1`,
  })
  const headers = (result.data.values && result.data.values[0]) || []
  const normalized = headers.map((cell) => String(cell).trim().toUpperCase())
  const updates = []
  if (!normalized.includes("CHECKED BY")) {
    updates.push({ range: `${escapeSheetTitle(title)}!G1`, values: [["CHECKED BY"]] })
  }
  if (!normalized.includes("AUDIT")) {
    updates.push({ range: `${escapeSheetTitle(title)}!H1`, values: [["AUDIT"]] })
  }
  for (const update of updates) {
    await sheets.spreadsheets.values.update({
      spreadsheetId: SHEETS_ID,
      range: update.range,
      valueInputOption: "USER_ENTERED",
      requestBody: { values: update.values },
    })
  }
  attendanceHeadersReady = true
}

function rowToGuest(values, rowNumber) {
  const [
    firstName = "",
    lastName = "",
    email = "",
    tableName = "",
    tableNumberRaw = "",
    checkedRaw = "",
    checkedBy = "",
    auditRaw = "",
  ] = values
  const tableNumber = Number.parseInt(String(tableNumberRaw), 10) || 0
  return {
    row: rowNumber,
    firstName: String(firstName),
    lastName: String(lastName),
    email: String(email),
    tableName: String(tableName || `Table ${tableNumber}`),
    tableNumber,
    checked: parseChecked(checkedRaw),
    checkedBy: String(checkedBy || "").trim(),
    audit: parseAudit(auditRaw),
  }
}

async function loadRoster() {
  await ensureAttendanceHeaders()
  const sheets = await getSheets()
  const title = await resolveTitle(SHEETS_ID, SHEET_GID, "attendance")
  const range = `${escapeSheetTitle(title)}!A:H`
  const result = await sheets.spreadsheets.values.get({
    spreadsheetId: SHEETS_ID,
    range,
    majorDimension: "ROWS",
  })
  const rows = result.data.values || []
  const guests = []
  for (let i = 1; i < rows.length; i++) {
    const values = rows[i] || []
    if (!String(values[0] ?? "").trim()) continue
    guests.push(rowToGuest(values, i + 1))
  }
  return guests
}

function rosterPayload(guests) {
  const checkedIn = guests.filter((guest) => guest.checked).length
  return {
    sheet: `google://${SHEETS_ID}#gid=${SHEET_GID}`,
    updatedAt: new Date().toISOString(),
    total: guests.length,
    checkedIn,
    guests,
  }
}

function buildRosterPayload(guests) {
  return rosterPayload(guests)
}

async function loadAllowlist() {
  const sheets = await getSheets()
  const title = await resolveTitle(ALLOWLIST_SHEETS_ID, ALLOWLIST_SHEET_GID, "allowlist")
  const result = await sheets.spreadsheets.values.get({
    spreadsheetId: ALLOWLIST_SHEETS_ID,
    range: `${escapeSheetTitle(title)}!A:C`,
    majorDimension: "ROWS",
  })
  const rows = result.data.values || []
  const staff = []
  for (let i = 1; i < rows.length; i++) {
    const [name = "", pin = "", privilegeRaw = ""] = rows[i] || []
    const privilege = normalizePrivilege(privilegeRaw)
    if (!String(name).trim() || !String(pin).trim() || !privilege) continue
    staff.push({
      row: i + 1,
      name: String(name).trim(),
      pin: String(pin).trim(),
      privilege,
    })
  }
  return staff
}

async function findStaffByPin(pin) {
  const staff = await loadAllowlist()
  return staff.find((person) => person.pin === pin) || null
}

async function setChecked(row, checked, actor) {
  if (!Number.isInteger(row) || row < 2) {
    throw Object.assign(new Error("A guest row is required."), { status: 400 })
  }
  if (!checked && actor.role !== "admin") {
    throw Object.assign(new Error("Only admins can undo check-in."), { status: 403 })
  }
  await ensureAttendanceHeaders()
  const sheets = await getSheets()
  const title = await resolveTitle(SHEETS_ID, SHEET_GID, "attendance")
  const guests = await loadRoster()
  const guest = guests.find((item) => item.row === row)
  if (!guest) {
    throw Object.assign(new Error("That guest is not on the sheet."), { status: 404 })
  }

  const audit = [...(guest.audit || [])]
  // Preserve prior "CHECKED BY" in history if this seat predates the AUDIT column.
  if (audit.length === 0 && guest.checkedBy) {
    audit.push({ at: "", action: "checkin", by: guest.checkedBy })
  }
  audit.push({
    at: new Date().toISOString(),
    action: checked ? "checkin" : "undo",
    by: actor.name,
  })

  const by = checked ? actor.name : ""
  const range = `${escapeSheetTitle(title)}!F${row}:H${row}`
  await sheets.spreadsheets.values.update({
    spreadsheetId: SHEETS_ID,
    range,
    valueInputOption: "USER_ENTERED",
    requestBody: {
      values: [[checked ? "TRUE" : "FALSE", by, serializeAudit(audit)]],
    },
  })
  guest.checked = checked
  guest.checkedBy = by
  guest.audit = audit
  const payload = buildRosterPayload(guests)
  return {
    guest,
    checkedIn: payload.checkedIn,
    total: payload.total,
  }
}

async function readBody(req) {
  // Vercel may already parse JSON onto req.body.
  if (req.body !== undefined && req.body !== null && req.body !== "") {
    if (typeof req.body === "string") return req.body
    if (Buffer.isBuffer(req.body)) return req.body.toString("utf8")
    return JSON.stringify(req.body)
  }
  const chunks = []
  for await (const chunk of req) chunks.push(chunk)
  return Buffer.concat(chunks).toString("utf8")
}

async function handleLogin(req, res) {
  const raw = await readBody(req)
  let payload
  try {
    payload = JSON.parse(raw || "{}")
  } catch {
    sendJson(res, 400, { error: "Invalid JSON body." })
    return
  }
  const pin = String(payload.pin ?? "").trim()
  if (!pin) {
    sendJson(res, 400, { error: "Enter your PIN." })
    return
  }
  try {
    const person = await findStaffByPin(pin)
    if (!person) {
      sendJson(res, 401, { error: "That PIN is not on the allowlist." })
      return
    }
    const token = signToken({ role: person.privilege, name: person.name })
    const session = verifyToken(token)
    sendJson(res, 200, {
      token,
      role: person.privilege,
      name: person.name,
      expiresAt: new Date(session.exp).toISOString(),
    })
  } catch (error) {
    console.error(error)
    sendJson(res, 500, { error: error.message || "Could not verify PIN against the allowlist." })
  }
}

async function handleCheckin(req, res, session) {
  const raw = await readBody(req)
  if (!raw.trim()) {
    sendJson(res, 400, { error: "Missing JSON body." })
    return
  }
  let payload
  try {
    payload = JSON.parse(raw)
  } catch {
    sendJson(res, 400, { error: "Invalid JSON body." })
    return
  }
  const row = Number.parseInt(String(payload.row), 10)
  if (!Number.isInteger(row)) {
    sendJson(res, 400, { error: "A guest row is required." })
    return
  }
  if (typeof payload.checked !== "boolean" && payload.checked !== true && payload.checked !== false) {
    sendJson(res, 400, { error: "Checked is required." })
    return
  }
  const checked = Boolean(payload.checked)
  try {
    const result = await setChecked(row, checked, session)
    const verb = checked ? "Checked in" : "Undone"
    console.log(
      `${verb} ${result.guest.firstName} ${result.guest.lastName} (${result.guest.tableName}) by ${session.name} (${session.role})`,
    )
    sendJson(res, 200, result)
  } catch (error) {
    const status = error.status || 500
    const message =
      status === 500 ? "The sheet did not update. Check credentials and sharing." : error.message
    console.error(error)
    sendJson(res, status, { error: message })
  }
}

async function handleListStaff(req, res) {
  try {
    const staff = await loadAllowlist()
    sendJson(res, 200, {
      staff: staff.map(({ row, name, privilege }) => ({ row, name, privilege })),
    })
  } catch (error) {
    console.error(error)
    sendJson(res, 500, { error: error.message || "Could not load staff allowlist." })
  }
}

async function handleCreateStaff(req, res, session) {
  const raw = await readBody(req)
  let payload
  try {
    payload = JSON.parse(raw || "{}")
  } catch {
    sendJson(res, 400, { error: "Invalid JSON body." })
    return
  }
  const name = String(payload.name ?? "").trim()
  const pin = String(payload.pin ?? "").trim()
  const privilege = normalizePrivilege(payload.privilege)
  if (!name || !pin || !privilege) {
    sendJson(res, 400, { error: "Name, PIN, and privilege (admin or staff) are required." })
    return
  }
  if (!/^\d{4,8}$/.test(pin)) {
    sendJson(res, 400, { error: "PIN must be 4–8 digits." })
    return
  }
  try {
    const existing = await loadAllowlist()
    if (existing.some((person) => person.pin === pin)) {
      sendJson(res, 409, { error: "That PIN is already assigned." })
      return
    }
    if (existing.some((person) => person.name.toLowerCase() === name.toLowerCase())) {
      sendJson(res, 409, { error: "That name is already on the allowlist." })
      return
    }
    // Bootstrap: if no staff yet, allow unauthenticated create of the first admin.
    if (!session) {
      if (existing.length > 0) {
        sendJson(res, 401, { error: "Sign in as admin to add staff." })
        return
      }
      if (privilege !== "admin") {
        sendJson(res, 400, { error: "The first allowlist user must be an admin." })
        return
      }
    }
    const sheets = await getSheets()
    const title = await resolveTitle(ALLOWLIST_SHEETS_ID, ALLOWLIST_SHEET_GID, "allowlist")
    await sheets.spreadsheets.values.append({
      spreadsheetId: ALLOWLIST_SHEETS_ID,
      range: `${escapeSheetTitle(title)}!A:C`,
      valueInputOption: "USER_ENTERED",
      insertDataOption: "INSERT_ROWS",
      requestBody: { values: [[name, pin, privilege]] },
    })
    sendJson(res, 201, { staff: { name, privilege } })
  } catch (error) {
    console.error(error)
    sendJson(res, 500, { error: error.message || "Could not add staff to the allowlist." })
  }
}

async function serveStatic(req, res, urlPath) {
  let relative = decodeURIComponent(urlPath).replace(/^\/+/, "")
  if (!relative) relative = "index.html"
  const full = path.resolve(root, relative)
  if (!full.startsWith(root + path.sep) && full !== root) {
    sendText(res, 403, "Forbidden")
    return
  }
  const allowed = new Set([".html", ".css", ".js", ".json", ".xlsx", ".svg", ".png", ".txt"])
  if (!allowed.has(path.extname(full).toLowerCase()) || !existsSync(full)) {
    sendText(res, 404, "Not found")
    return
  }
  const type = contentTypeFor(full)
  res.writeHead(200, {
    "Content-Type": type,
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  })
  createReadStream(full).pipe(res)
}

function resolvePathname(req) {
  const host = req.headers.host || "localhost"
  let pathname = "/"
  try {
    pathname = new URL(req.url || "/", `http://${host}`).pathname
  } catch {
    pathname = String(req.url || "/").split("?")[0] || "/"
  }

  const forwarded = req.headers["x-forwarded-uri"] || req.headers["x-invoke-path"]
  if (typeof forwarded === "string") {
    const forwardedPath = forwarded.split("?")[0]
    if (forwardedPath.startsWith("/api/")) pathname = forwardedPath
  }

  const slug = req.query?.path
  if (slug) {
    const parts = (Array.isArray(slug) ? slug : String(slug).split("/")).filter(Boolean)
    const fromSlug = `/api/${parts.join("/")}`
    const stripped = pathname.replace(/\/+$/, "")
    if (!stripped.startsWith("/api/") || stripped === "/api" || stripped.includes("[...")) {
      pathname = fromSlug
    }
  }

  if (pathname.length > 1 && pathname.endsWith("/")) pathname = pathname.slice(0, -1)
  return pathname
}

export async function handleRequest(req, res, { serveFiles = true } = {}) {
  const pathname = resolvePathname(req)
  const url = { pathname }
  const method = req.method || "GET"
  console.log(`${new Date().toISOString().slice(11, 19)}  ${method} ${url.pathname}`)

  if (url.pathname === "/favicon.ico") {
    res.writeHead(204)
    res.end()
    return
  }

  if (url.pathname === "/api/health" && method === "GET") {
    sendJson(res, 200, {
      ok: true,
      sheetId: SHEETS_ID,
      sheetGid: SHEET_GID,
      allowlistId: ALLOWLIST_SHEETS_ID,
      credentials: hasCredentials(),
    })
    return
  }

  if (url.pathname === "/api/login" && method === "POST") {
    await handleLogin(req, res)
    return
  }

  if (url.pathname === "/api/me" && method === "GET") {
    const session = requireAuth(req, res)
    if (!session) return
    sendJson(res, 200, {
      role: session.role,
      name: session.name,
      expiresAt: new Date(session.exp).toISOString(),
    })
    return
  }

  if (url.pathname === "/api/staff/status" && method === "GET") {
    try {
      const staff = await loadAllowlist()
      sendJson(res, 200, { empty: staff.length === 0, count: staff.length })
    } catch (error) {
      console.error(error)
      sendJson(res, 500, { error: error.message || "Could not read staff allowlist." })
    }
    return
  }

  if (url.pathname === "/api/staff/check-pin" && method === "POST") {
    if (!requireAuth(req, res, ["admin"])) return
    const raw = await readBody(req)
    let payload
    try {
      payload = JSON.parse(raw || "{}")
    } catch {
      sendJson(res, 400, { error: "Invalid JSON body." })
      return
    }
    const pin = String(payload.pin ?? "").trim()
    if (!/^\d{4,8}$/.test(pin)) {
      sendJson(res, 400, { error: "PIN must be 4–8 digits." })
      return
    }
    try {
      const existing = await loadAllowlist()
      const taken = existing.some((person) => person.pin === pin)
      sendJson(res, 200, { available: !taken })
    } catch (error) {
      console.error(error)
      sendJson(res, 500, { error: error.message || "Could not check PIN uniqueness." })
    }
    return
  }

  if (url.pathname === "/api/staff" && method === "GET") {
    if (!requireAuth(req, res, ["admin"])) return
    await handleListStaff(req, res)
    return
  }

  if (url.pathname === "/api/staff" && method === "POST") {
    const session = getBearerSession(req)
    if (session && session.role !== "admin") {
      sendJson(res, 403, { error: "Only admins can add staff." })
      return
    }
    if (!session) {
      // Bootstrap path when allowlist is empty — verified inside handler.
      await handleCreateStaff(req, res, null)
      return
    }
    await handleCreateStaff(req, res, session)
    return
  }

  if (url.pathname === "/api/roster" && method === "GET") {
    if (!requireAuth(req, res)) return
    try {
      const guests = await loadRoster()
      const payload = buildRosterPayload(guests)
      sendJson(res, 200, payload)
    } catch (error) {
      console.error(error)
      const raw = error.message || "Could not load the Google Sheet."
      const permissionDenied =
        /permission|PERMISSION_DENIED|forbidden|403/i.test(raw) || error.code === 403
      const message = permissionDenied
        ? "Google Sheets permission denied. Share both spreadsheets with the service account email as Editor."
        : raw
      sendJson(res, 500, { error: message })
    }
    return
  }

  if (url.pathname === "/api/checkin" && method === "POST") {
    const session = requireAuth(req, res)
    if (!session) return
    await handleCheckin(req, res, session)
    return
  }

  if (url.pathname.startsWith("/api/")) {
    sendJson(res, 404, { error: "Not found" })
    return
  }

  if (method !== "GET" && method !== "HEAD") {
    sendText(res, 405, "Method not allowed")
    return
  }

  if (!serveFiles) {
    sendText(res, 404, "Not found")
    return
  }

  await serveStatic(req, res, url.pathname)
}

export function getServerInfo() {
  return {
    sheetsId: SHEETS_ID,
    sheetGid: SHEET_GID,
    allowlistId: ALLOWLIST_SHEETS_ID,
    allowlistGid: ALLOWLIST_SHEET_GID,
    credentialsPath: CREDENTIALS_PATH,
    hasCredentials: hasCredentials(),
  }
}
