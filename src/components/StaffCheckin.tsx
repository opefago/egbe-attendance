import { useEffect, useMemo, useRef, useState } from "react"
import { LogOut, Search } from "lucide-react"
import { GuestList } from "@/components/GuestList"
import { TableDetail } from "@/components/TableDetail"
import { TablePlan } from "@/components/TablePlan"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Progress } from "@/components/ui/progress"
import { SelectField } from "@/components/ui/select-field"
import { Separator } from "@/components/ui/separator"
import { useIsMobileLayout } from "@/hooks/useMediaQuery"
import { useRoster } from "@/hooks/useRoster"
import { ApiError, apiFetch } from "@/lib/api"
import type { Session } from "@/lib/auth"
import {
  filterGuests,
  filterPlanTables,
  fullName,
  groupByTable,
  guestLabel,
  guestMatches,
  initials,
  seatLabel,
  writeLocalChecks,
} from "@/lib/guests"
import type { Filter, Guest } from "@/lib/types"
import { cn } from "@/lib/utils"

type StaffCheckinProps = {
  session: Session
  onSignOut: () => void
  onUnauthorized: () => void
}

export function StaffCheckin({ session, onSignOut, onUnauthorized }: StaffCheckinProps) {
  const { guests, setGuests, source, status, setStatus } = useRoster(true, 0, onUnauthorized)
  const isMobile = useIsMobileLayout()
  const [query, setQuery] = useState("")
  const [filter, setFilter] = useState<Filter>("all")
  const [tableNumber, setTableNumber] = useState<number | "all">("all")
  const [selectedRow, setSelectedRow] = useState<number | null>(null)
  const [pendingRows, setPendingRows] = useState<number[]>([])
  const [scrollTarget, setScrollTarget] = useState<"table" | "list" | null>(null)
  const [confirmAction, setConfirmAction] = useState<{ guest: Guest; checked: boolean } | null>(null)
  const [openTable, setOpenTable] = useState<number | null>(null)
  const searchRef = useRef<HTMLInputElement>(null)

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

  const visible = useMemo(
    () =>
      filterGuests(guests, {
        query,
        filter,
        tableNumber: tableNumber === "all" ? null : tableNumber,
      }),
    [guests, query, filter, tableNumber],
  )
  const tables = groupByTable(guests)
  const visibleGroups = groupByTable(visible)
  const selected = guests.find((guest) => guest.row === selectedRow) ?? null
  const detailTable = tables.find((table) => table.tableNumber === openTable) ?? null
  const planTables = useMemo(
    () =>
      filterPlanTables(tables, {
        compact: isMobile,
        tableNumber,
        queryActive: Boolean(query.trim()),
        matchedTableNumbers: hotTables,
        focusTableNumber: selected?.tableNumber ?? openTable,
      }),
    [tables, isMobile, tableNumber, query, hotTables, selected?.tableNumber, openTable],
  )

  function updateQuery(value: string) {
    setQuery(value)
    const found = value.trim() ? guests.filter((guest) => guestMatches(guest, value)) : []
    if (!value.trim()) setSelectedRow(null)
    else if (found.length === 1) setSelectedRow(found[0].row)
    else setSelectedRow(null)
    setScrollTarget(value.trim() ? "table" : null)
  }

  function requestCheck(guest: Guest, checked: boolean) {
    if (pendingRows.includes(guest.row)) return
    setConfirmAction({ guest, checked })
  }

  async function setChecked(guest: Guest, checked: boolean) {
    if (pendingRows.includes(guest.row)) return
    const previous = guests
    const next = guests.map((item) =>
      item.row === guest.row
        ? { ...item, checked, checkedBy: checked ? session.name : "" }
        : item,
    )
    setPendingRows((rows) => [...rows, guest.row])
    setGuests(next)
    try {
      if (source !== "api") {
        writeLocalChecks(next)
        setStatus("Saved on this phone. Google Sheets was not updated.")
        return
      }
      await apiFetch("/api/checkin", {
        method: "POST",
        body: JSON.stringify({ row: guest.row, checked }),
      })
      setStatus(
        checked
          ? `Saved ${guestLabel(guest)} to Google Sheets (by ${session.name})`
          : `Cleared ${guestLabel(guest)} on Google Sheets`,
      )
    } catch (error) {
      setGuests(previous)
      if (error instanceof ApiError && error.status === 401) {
        onUnauthorized()
        return
      }
      setStatus(error instanceof Error ? error.message : "Google Sheets did not update.")
    } finally {
      setPendingRows((rows) => rows.filter((row) => row !== guest.row))
    }
  }

  const filters: { id: Filter; label: string; count: number }[] = [
    { id: "all", label: "All", count: guests.length },
    { id: "waiting", label: "Waiting", count: guests.length - checkedCount },
    { id: "in", label: "Checked in", count: checkedCount },
  ]

  const sheetConnected = source === "api"
  const sheetLoading = source === "none" && status.startsWith("Loading")
  const sheetTone = sheetConnected ? "ok" : sheetLoading ? "loading" : "error"
  const sheetToneLabel =
    sheetTone === "ok"
      ? "Google Sheet connected"
      : sheetTone === "loading"
        ? "Connecting to Google Sheet"
        : "Google Sheet issue"

  return (
    <div className="flex min-h-dvh flex-col bg-background lg:h-dvh lg:overflow-hidden">
      <header className="sticky top-0 z-20 shrink-0 border-b bg-background">
        <div className="flex items-center gap-3 px-4 py-3">
          <div className="min-w-0">
            <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <span
                className={cn(
                  "inline-block size-2 shrink-0 rounded-full",
                  sheetTone === "ok" && "bg-emerald-500",
                  sheetTone === "error" && "bg-red-500",
                  sheetTone === "loading" && "animate-pulse bg-amber-400",
                )}
                title={sheetToneLabel}
                aria-hidden
              />
              Staff · {session.name}
            </p>
            <h1 className="text-xl font-medium tracking-tight">Find a seat</h1>
          </div>
          <div className="ml-auto w-28 text-right sm:w-48">
            <Progress value={progress} aria-label="Checked in" className="mb-1 hidden sm:flex" />
            <p className="text-xs text-muted-foreground">
              {guests.length ? `${checkedCount} of ${guests.length} checked in` : "No guests loaded"}
            </p>
          </div>
          <Button type="button" variant="outline" className="shrink-0" onClick={onSignOut}>
            <LogOut />
            Sign out
          </Button>
        </div>
        <div className="px-4 pb-3">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              ref={searchRef}
              value={query}
              onChange={(event) => updateQuery(event.target.value)}
              placeholder="Search a name, seat, or table"
              aria-label="Search guests"
              className="pr-20 pl-10"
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
          <div className="mt-2">
            <label htmlFor="staff-table-filter" className="sr-only">
              Filter by table
            </label>
            <SelectField
              id="staff-table-filter"
              value={tableNumber === "all" ? "all" : String(tableNumber)}
              onChange={(event) => {
                const value = event.target.value
                setTableNumber(value === "all" ? "all" : Number(value))
              }}
            >
              <option value="all">All tables</option>
              {tables.map((table) => {
                const present = table.guests.filter((guest) => guest.checked).length
                return (
                  <option key={table.tableNumber} value={table.tableNumber}>
                    Table {table.tableNumber} · {table.tableName} ({present}/{table.guests.length})
                  </option>
                )
              })}
            </SelectField>
          </div>
          {selected ? (
            <div className="mt-2 flex items-center gap-3 rounded-lg border bg-muted/50 p-2">
              <span className="flex size-9 shrink-0 flex-col items-center justify-center rounded-full bg-background text-[10px] leading-none font-medium">
                <span className="text-[9px] text-muted-foreground">S{selected.seatNumber}</span>
                <span className="mt-0.5 text-[11px]">{initials(selected)}</span>
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">
                  {fullName(selected) || seatLabel(selected)}
                </span>
                <span className="block text-xs text-muted-foreground">
                  {seatLabel(selected)} · {selected.tableName}
                  {selected.checked ? " · checked in" : ""}
                </span>
              </span>
              <Button
                type="button"
                variant={selected.checked ? "outline" : "default"}
                disabled={pendingRows.includes(selected.row)}
                onClick={() => requestCheck(selected, !selected.checked)}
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
          <p
            className={cn(
              "mt-2 flex items-start gap-1.5 text-xs",
              sheetTone === "error" ? "text-red-600 dark:text-red-400" : "text-muted-foreground",
            )}
            role="status"
            aria-live="polite"
          >
            <span
              className={cn(
                "mt-1 inline-block size-2 shrink-0 rounded-full",
                sheetTone === "ok" && "bg-emerald-500",
                sheetTone === "error" && "bg-red-500",
                sheetTone === "loading" && "animate-pulse bg-amber-400",
              )}
              aria-label={sheetToneLabel}
            />
            <span>{status}</span>
          </p>
        </div>
      </header>

      <main className="grid grid-cols-1 lg:min-h-0 lg:flex-1 lg:grid-cols-[minmax(0,1fr)_24rem]">
        <aside className="min-h-0 bg-muted/30 lg:order-2 lg:overflow-y-auto lg:border-l" aria-label="Guest list">
          <GuestList
            groups={visibleGroups}
            allGuests={guests}
            showing={visible.length}
            query={query}
            selectedRow={selectedRow}
            pendingRows={pendingRows}
            onSelect={(row) => {
              const guest = guests.find((item) => item.row === row)
              setSelectedRow(row)
              if (isMobile && guest) setTableNumber(guest.tableNumber)
              setScrollTarget("table")
            }}
            onToggle={(guest) => requestCheck(guest, !guest.checked)}
          />
        </aside>
        <Separator className="lg:hidden" />
        <section className="min-h-0 lg:order-1 lg:overflow-y-auto" aria-label="Table plan">
          <div className="px-4 pt-4">
            <h2 className="text-base font-medium">Tables</h2>
          </div>
          <TablePlan
            tables={planTables}
            hotTables={hotTables}
            matchedRows={matchedRows}
            selectedRow={selectedRow}
            onSelect={(row) => {
              const guest = guests.find((item) => item.row === row)
              setSelectedRow(row)
              if (guest) setTableNumber(guest.tableNumber)
              setScrollTarget("list")
            }}
            onTableOpen={(number) => {
              setTableNumber(number)
              setOpenTable(number)
            }}
          />
        </section>
      </main>

      <TableDetail
        table={detailTable}
        pendingRows={pendingRows}
        canCheckIn
        onClose={() => setOpenTable(null)}
        onToggle={(guest) => requestCheck(guest, !guest.checked)}
      />

      <AlertDialog
        open={confirmAction != null}
        onOpenChange={(open) => {
          if (!open) setConfirmAction(null)
        }}
      >
        <AlertDialogContent size="sm">
          <AlertDialogHeader>
            <AlertDialogTitle>
              {confirmAction?.checked ? "Check in this seat?" : "Undo check-in?"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {confirmAction
                ? confirmAction.checked
                  ? `Mark ${guestLabel(confirmAction.guest)} at ${confirmAction.guest.tableName} as arrived.`
                  : `Clear check-in for ${guestLabel(confirmAction.guest)} at ${confirmAction.guest.tableName}.`
                : null}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant={confirmAction?.checked ? "default" : "destructive"}
              onClick={() => {
                if (!confirmAction) return
                const { guest, checked } = confirmAction
                setConfirmAction(null)
                void setChecked(guest, checked)
              }}
            >
              {confirmAction?.checked ? "Check in" : "Undo"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
