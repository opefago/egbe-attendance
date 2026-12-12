import { useEffect, useMemo, useRef, useState } from "react"
import { Search } from "lucide-react"
import { GuestList } from "@/components/GuestList"
import { TablePlan } from "@/components/TablePlan"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Progress } from "@/components/ui/progress"
import { Separator } from "@/components/ui/separator"
import {
  applyLocalChecks,
  fullName,
  groupByTable,
  guestMatches,
  initials,
  normalizeRoster,
  toCsv,
  writeLocalChecks,
} from "@/lib/guests"
import type { Filter, Guest, SheetSource } from "@/lib/types"

export default function App() {
  const [guests, setGuests] = useState<Guest[]>([])
  const [query, setQuery] = useState("")
  const [filter, setFilter] = useState<Filter>("all")
  const [selectedRow, setSelectedRow] = useState<number | null>(null)
  const [source, setSource] = useState<SheetSource>("none")
  const [status, setStatus] = useState("Loading the sheet…")
  const [pendingRows, setPendingRows] = useState<number[]>([])
  const [scrollTarget, setScrollTarget] = useState<"table" | "list" | null>(null)
  const searchRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    let active = true
    async function load() {
      try {
        const response = await fetch("/api/roster", { cache: "no-store" })
        if (!response.ok) throw new Error("api")
        const payload = await response.json()
        if (!active) return
        setGuests(normalizeRoster(payload))
        setSource("api")
        setStatus("Local sheet connected")
      } catch {
        try {
          const response = await fetch("/data/roster.json", { cache: "no-store" })
          if (!response.ok) throw new Error("file")
          const payload = await response.json()
          if (!active) return
          setGuests(applyLocalChecks(normalizeRoster(payload)))
          setSource("local")
          setStatus("Saved on this phone. Start the server to write the Excel file.")
        } catch {
          if (!active) return
          setGuests([])
          setSource("none")
          setStatus("Could not load the sheet. Run start.bat, then refresh.")
        }
      }
    }
    void load()
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "/" && document.activeElement !== searchRef.current) {
        event.preventDefault()
        searchRef.current?.focus()
      }
      if (event.key === "Escape") {
        setQuery("")
        setSelectedRow(null)
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [])

  useEffect(() => {
    if (!scrollTarget) return
    const guest = guests.find((item) => item.row === selectedRow)
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches
    const behavior = reduce ? "auto" : "smooth"
    if (scrollTarget === "table" && guest) {
      document.getElementById(`table-${guest.tableNumber}`)?.scrollIntoView({ block: "nearest", behavior })
    }
    if (scrollTarget === "list" && selectedRow != null) {
      document.getElementById(`guest-${selectedRow}`)?.scrollIntoView({ block: "nearest", behavior })
    }
    setScrollTarget(null)
  }, [scrollTarget, selectedRow, guests])

  const checkedCount = guests.filter((guest) => guest.checked).length
  const progress = guests.length ? (checkedCount / guests.length) * 100 : 0
  const matches = useMemo(
    () => (query.trim() ? guests.filter((guest) => guestMatches(guest, query)) : []),
    [guests, query],
  )
  const matchedRows = useMemo(() => new Set(matches.map((guest) => guest.row)), [matches])
  const hotTables = useMemo(() => {
    if (query.trim()) return new Set(matches.map((guest) => guest.tableNumber))
    const selected = guests.find((guest) => guest.row === selectedRow)
    return new Set(selected ? [selected.tableNumber] : [])
  }, [guests, matches, query, selectedRow])

  const visible = guests.filter((guest) => {
    if (query.trim()) return guestMatches(guest, query)
    if (filter === "waiting") return !guest.checked
    if (filter === "in") return guest.checked
    return true
  })
  const visibleGroups = groupByTable(visible)
  const selected = guests.find((guest) => guest.row === selectedRow) ?? null

  function updateQuery(value: string) {
    setQuery(value)
    const found = value.trim() ? guests.filter((guest) => guestMatches(guest, value)) : []
    if (!value.trim()) setSelectedRow(null)
    else if (found.length === 1) setSelectedRow(found[0].row)
    else setSelectedRow(null)
    setScrollTarget(value.trim() ? "table" : null)
  }

  function selectFromList(row: number) {
    setSelectedRow(row)
    setScrollTarget("table")
  }

  function selectFromSeat(row: number) {
    setSelectedRow(row)
    setScrollTarget("list")
  }

  async function setChecked(guest: Guest, checked: boolean) {
    if (pendingRows.includes(guest.row)) return
    const previous = guests
    const next = guests.map((item) => (item.row === guest.row ? { ...item, checked } : item))
    setPendingRows((rows) => [...rows, guest.row])
    setGuests(next)
    try {
      if (source !== "api") {
        writeLocalChecks(next)
        setStatus("Saved on this phone. The Excel file was not updated.")
        return
      }
      const response = await fetch("/api/checkin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ row: guest.row, checked }),
      })
      const payload = await response.json().catch(() => ({}))
      if (!response.ok) {
        const message = typeof payload.error === "string" ? payload.error : "The sheet did not update."
        throw new Error(message)
      }
      setStatus(checked ? `Saved ${fullName(guest)} to the sheet` : `Cleared ${fullName(guest)} on the sheet`)
    } catch (error) {
      setGuests(previous)
      setStatus(error instanceof Error ? error.message : "The sheet did not update.")
    } finally {
      setPendingRows((rows) => rows.filter((row) => row !== guest.row))
    }
  }

  function downloadSheet() {
    if (source === "api") {
      const link = document.createElement("a")
      link.href = `/data/attendance.xlsx?t=${Date.now()}`
      link.download = "Table arrangement.xlsx"
      link.click()
      return
    }
    const blob = new Blob([toCsv(guests)], { type: "text/csv;charset=utf-8" })
    const url = URL.createObjectURL(blob)
    const link = document.createElement("a")
    link.href = url
    link.download = "attendance.csv"
    link.click()
    URL.revokeObjectURL(url)
  }

  const filters: { id: Filter; label: string; count: number }[] = [
    { id: "all", label: "All", count: guests.length },
    { id: "waiting", label: "Waiting", count: guests.length - checkedCount },
    { id: "in", label: "Checked in", count: checkedCount },
  ]

  return (
    <div className="flex min-h-dvh flex-col bg-background lg:h-dvh lg:overflow-hidden">
      <header className="sticky top-0 z-20 shrink-0 border-b bg-background">
        <div className="flex items-center gap-3 px-4 py-3">
          <div className="min-w-0">
            <p className="text-xs text-muted-foreground">Egbe attendance</p>
            <h1 className="text-xl font-medium tracking-tight">Find a seat</h1>
          </div>
          <div className="ml-auto w-28 text-right sm:w-48">
            <Progress value={progress} aria-label="Checked in" className="mb-1 hidden sm:flex" />
            <p className="text-xs text-muted-foreground">
              {guests.length ? `${checkedCount} of ${guests.length} checked in` : "No guests loaded"}
            </p>
          </div>
          <Button type="button" variant="outline" className="shrink-0" onClick={downloadSheet}>
            Download
          </Button>
        </div>
        <div className="px-4 pb-3">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              ref={searchRef}
              value={query}
              onChange={(event) => updateQuery(event.target.value)}
              placeholder="Search a name or table"
              aria-label="Search guests"
              className="h-10 pr-20 pl-9 text-base"
            />
            {query ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="absolute top-1/2 right-1 -translate-y-1/2"
                onClick={() => {
                  updateQuery("")
                  searchRef.current?.focus()
                }}
              >
                Clear
              </Button>
            ) : null}
          </div>
          <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label="Filter the guest list">
            {filters.map((item) => (
              <Button
                key={item.id}
                type="button"
                size="sm"
                variant={filter === item.id ? "default" : "outline"}
                aria-pressed={filter === item.id}
                onClick={() => setFilter(item.id)}
              >
                {item.label} {item.count}
              </Button>
            ))}
          </div>
          {selected ? (
            <div className="mt-2 flex items-center gap-3 rounded-lg border bg-muted/50 p-2">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-background text-xs font-medium">
                {initials(selected)}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{fullName(selected)}</span>
                <span className="block text-xs text-muted-foreground">
                  {selected.tableName}
                  {selected.checked ? " · checked in" : ""}
                </span>
              </span>
              <Button
                type="button"
                variant={selected.checked ? "outline" : "default"}
                disabled={pendingRows.includes(selected.row)}
                onClick={() => setChecked(selected, !selected.checked)}
              >
                {selected.checked ? "Undo" : "Check in"}
              </Button>
            </div>
          ) : query.trim() && matches.length === 0 ? (
            <p className="mt-2 text-sm text-muted-foreground">No one matches “{query.trim()}”.</p>
          ) : matches.length > 1 ? (
            <p className="mt-2 text-sm text-muted-foreground">
              {matches.length} matches · {[...new Set(matches.map((guest) => guest.tableName))].join(", ")}
            </p>
          ) : null}
          <p className="mt-2 text-xs text-muted-foreground">{status}</p>
        </div>
      </header>

      <main className="grid grid-cols-1 lg:min-h-0 lg:flex-1 lg:grid-cols-[minmax(0,1fr)_24rem]">
        <section className="min-h-0 lg:overflow-y-auto" aria-label="Table plan">
          <div className="px-4 pt-4">
            <h2 className="text-base font-medium">Tables</h2>
          </div>
          <TablePlan
            tables={groupByTable(guests)}
            hotTables={hotTables}
            matchedRows={matchedRows}
            selectedRow={selectedRow}
            onSelect={selectFromSeat}
          />
        </section>
        <Separator className="lg:hidden" />
        <aside className="min-h-0 bg-muted/30 lg:overflow-y-auto lg:border-l" aria-label="Guest list">
          <GuestList
            groups={visibleGroups}
            allGuests={guests}
            showing={visible.length}
            query={query}
            selectedRow={selectedRow}
            pendingRows={pendingRows}
            onSelect={selectFromList}
            onToggle={(guest) => setChecked(guest, !guest.checked)}
          />
        </aside>
      </main>
    </div>
  )
}
