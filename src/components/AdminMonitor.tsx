import { useMemo, useState } from "react"
import { Check, LogOut, RefreshCw, Search } from "lucide-react"
import { CheckInConfirm } from "@/components/CheckInConfirm"
import { TableDetail } from "@/components/TableDetail"
import { TablePlan } from "@/components/TablePlan"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Progress } from "@/components/ui/progress"
import { SelectField } from "@/components/ui/select-field"
import { Separator } from "@/components/ui/separator"
import { useCheckIn } from "@/hooks/useCheckIn"
import { useIsMobileLayout } from "@/hooks/useMediaQuery"
import { useRoster } from "@/hooks/useRoster"
import { ApiError } from "@/lib/api"
import type { Session } from "@/lib/auth"
import {
  filterGuests,
  filterPlanTables,
  fullName,
  groupByTable,
  guestMatches,
  initials,
  seatLabel,
  toCsv,
} from "@/lib/guests"
import type { Filter, Guest } from "@/lib/types"
import { cn } from "@/lib/utils"

type AdminMonitorProps = {
  session: Session
  onSignOut: () => void
  onUnauthorized: () => void
  onManageStaff: () => void
  onOpenGuests: () => void
  onOpenTables: () => void
}

export function AdminMonitor({
  session,
  onSignOut,
  onUnauthorized,
  onManageStaff,
  onOpenGuests,
  onOpenTables,
}: AdminMonitorProps) {
  const { guests, setGuests, source, status, setStatus, reload } = useRoster(true, 15000, onUnauthorized)
  const { pendingRows, confirmAction, setConfirmAction, requestCheck, confirmPending } = useCheckIn({
    guests,
    setGuests,
    source,
    setStatus,
    actorName: session.name,
    onUnauthorized,
  })
  const isMobile = useIsMobileLayout()
  const [query, setQuery] = useState("")
  const [filter, setFilter] = useState<Filter>("all")
  const [tableNumber, setTableNumber] = useState<number | "all">("all")
  const [selectedRow, setSelectedRow] = useState<number | null>(null)
  const [openTable, setOpenTable] = useState<number | null>(null)
  const [refreshing, setRefreshing] = useState(false)

  const checkedCount = guests.filter((guest) => guest.checked).length
  const waitingCount = guests.length - checkedCount
  const progress = guests.length ? (checkedCount / guests.length) * 100 : 0
  const tables = groupByTable(guests)
  const completeTables = tables.filter((table) => table.guests.every((guest) => guest.checked)).length

  const visible = useMemo(
    () =>
      filterGuests(guests, {
        query,
        filter,
        tableNumber: tableNumber === "all" ? null : tableNumber,
      }),
    [guests, query, filter, tableNumber],
  )

  const matches = useMemo(
    () => (query.trim() ? guests.filter((guest) => guestMatches(guest, query)) : []),
    [guests, query],
  )
  const matchedRows = useMemo(() => new Set(matches.map((guest) => guest.row)), [matches])
  const hotTables = useMemo(() => {
    if (query.trim()) return new Set(matches.map((guest) => guest.tableNumber))
    if (openTable != null) return new Set([openTable])
    const selected = guests.find((guest) => guest.row === selectedRow)
    return new Set(selected ? [selected.tableNumber] : [])
  }, [guests, matches, query, selectedRow, openTable])

  const selected = guests.find((guest) => guest.row === selectedRow) ?? null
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

  const detailTable = useMemo(() => {
    const base = tables.find((table) => table.tableNumber === openTable)
    if (!base) return null
    return {
      ...base,
      guests: guests
        .filter((guest) => guest.tableNumber === openTable)
        .sort((a, b) => a.seatNumber - b.seatNumber || a.row - b.row),
    }
  }, [tables, openTable, guests])

  const sheetConnected = source === "api"
  const sheetLoading = source === "none" && status.startsWith("Loading")
  const sheetTone = sheetConnected ? "ok" : sheetLoading ? "loading" : "error"

  function downloadSheet() {
    const blob = new Blob([toCsv(guests)], { type: "text/csv;charset=utf-8" })
    const url = URL.createObjectURL(blob)
    const link = document.createElement("a")
    link.href = url
    link.download = "attendance.csv"
    link.click()
    URL.revokeObjectURL(url)
  }

  async function refresh() {
    setRefreshing(true)
    try {
      await reload()
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) onUnauthorized()
    } finally {
      setRefreshing(false)
    }
  }

  const filters: { id: Filter; label: string; count: number }[] = [
    { id: "all", label: "All", count: guests.length },
    { id: "waiting", label: "Waiting", count: waitingCount },
    { id: "in", label: "Checked in", count: checkedCount },
  ]

  return (
    <div className="flex min-h-dvh flex-col bg-background lg:h-dvh lg:overflow-hidden">
      <header className="sticky top-0 z-20 shrink-0 border-b bg-background">
        <div className="flex flex-wrap items-center gap-3 px-4 py-3">
          <div className="min-w-0">
            <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <span
                className={cn(
                  "inline-block size-2 shrink-0 rounded-full",
                  sheetTone === "ok" && "bg-emerald-500",
                  sheetTone === "error" && "bg-red-500",
                  sheetTone === "loading" && "animate-pulse bg-amber-400",
                )}
                aria-hidden
              />
              Admin · {session.name}
            </p>
            <h1 className="text-xl font-medium tracking-tight">Room monitor</h1>
          </div>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <Button type="button" variant="outline" size="sm" onClick={onOpenTables}>
              Tables
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={onOpenGuests}>
              Guests
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={onManageStaff}>
              Staff
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={() => void refresh()} disabled={refreshing}>
              <RefreshCw className={cn(refreshing && "animate-spin")} />
              Refresh
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={downloadSheet}>
              Download
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={onSignOut}>
              <LogOut />
              Sign out
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 px-4 pb-3 sm:grid-cols-4">
          <Stat label="Guests" value={String(guests.length)} />
          <Stat label="Checked in" value={String(checkedCount)} tone="ok" />
          <Stat label="Waiting" value={String(waitingCount)} tone="warn" />
          <Stat label="Tables full" value={`${completeTables}/${tables.length}`} />
        </div>

        <div className="px-4 pb-3">
          <Progress value={progress} aria-label="Checked in" className="mb-2" />
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search guests, seats, or tables"
              className="pl-10"
            />
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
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
            <label htmlFor="monitor-table-filter" className="sr-only">
              Filter by table
            </label>
            <SelectField
              id="monitor-table-filter"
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
          <p
            className={cn(
              "mt-2 text-xs",
              sheetTone === "error" ? "text-red-600 dark:text-red-400" : "text-muted-foreground",
            )}
          >
            {visible.length} showing · {status}
          </p>
        </div>
      </header>

      <main className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <aside className="min-h-0 overflow-y-auto bg-muted/20 lg:order-2 lg:border-l" aria-label="Guest list">
          <div className="sticky top-0 z-10 border-b bg-background px-4 py-3">
            <h2 className="text-base font-medium">Guest list</h2>
            <p className="text-xs text-muted-foreground">{visible.length} showing</p>
          </div>
          <ul className="p-2">
            {visible.length === 0 ? (
              <li className="px-2 py-8 text-center text-sm text-muted-foreground">No guests in this filter.</li>
            ) : (
              visible.map((guest) => (
                <GuestRow
                  key={guest.row}
                  guest={guest}
                  selected={guest.row === selectedRow}
                  pending={pendingRows.includes(guest.row)}
                  onSelect={() => {
                    setSelectedRow(guest.row)
                    if (isMobile) setTableNumber(guest.tableNumber)
                    setOpenTable(guest.tableNumber)
                  }}
                  onToggle={() => requestCheck(guest, !guest.checked)}
                />
              ))
            )}
          </ul>
        </aside>

        <Separator className="lg:hidden" />

        <section className="min-h-0 overflow-y-auto lg:order-1" aria-label="Tables">
          <div className="px-4 pt-4">
            <h2 className="text-base font-medium">Tables</h2>
            <p className="text-xs text-muted-foreground">Tap a table for seat details</p>
          </div>
          <TablePlan
            tables={planTables}
            hotTables={hotTables}
            matchedRows={matchedRows}
            selectedRow={selectedRow}
            onSelect={(row) => {
              setSelectedRow(row)
              const guest = guests.find((item) => item.row === row)
              if (guest) {
                setTableNumber(guest.tableNumber)
                setOpenTable(guest.tableNumber)
              }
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

      <CheckInConfirm
        action={confirmAction}
        onOpenChange={(open) => {
          if (!open) setConfirmAction(null)
        }}
        onConfirm={confirmPending}
      />
    </div>
  )
}

function Stat({
  label,
  value,
  tone,
}: {
  label: string
  value: string
  tone?: "ok" | "warn"
}) {
  return (
    <div className="rounded-xl border bg-muted/30 px-3 py-2">
      <p className="text-[11px] tracking-wide text-muted-foreground uppercase">{label}</p>
      <p
        className={cn(
          "mt-0.5 text-xl font-medium tabular-nums",
          tone === "ok" && "text-emerald-700 dark:text-emerald-300",
          tone === "warn" && "text-amber-800 dark:text-amber-200",
        )}
      >
        {value}
      </p>
    </div>
  )
}

function GuestRow({
  guest,
  selected,
  pending,
  onSelect,
  onToggle,
}: {
  guest: Guest
  selected: boolean
  pending: boolean
  onSelect: () => void
  onToggle: () => void
}) {
  const name = fullName(guest)
  return (
    <li
      className={cn(
        "flex items-center gap-1 rounded-lg",
        selected && "ring-1 ring-foreground/10",
        guest.checked && "bg-emerald-500/5",
      )}
    >
      <button
        type="button"
        onClick={onSelect}
        className="flex min-w-0 flex-1 items-center gap-3 rounded-lg px-2 py-2 text-left hover:bg-muted"
      >
        <span className="flex size-9 shrink-0 flex-col items-center justify-center rounded-full bg-background text-[10px] leading-none font-medium ring-1 ring-foreground/10">
          <span className="text-[9px] text-muted-foreground">S{guest.seatNumber}</span>
          <span className="mt-0.5 text-[11px]">{initials(guest)}</span>
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium">{name || seatLabel(guest)}</span>
          <span className="block truncate text-xs text-muted-foreground">
            {seatLabel(guest)} · {guest.tableName}
          </span>
          {guest.checked && guest.checkedBy ? (
            <span className="block truncate text-xs text-muted-foreground">
              Checked in by {guest.checkedBy}
            </span>
          ) : null}
        </span>
      </button>
      <Button
        type="button"
        size="icon"
        variant={guest.checked ? "default" : "outline"}
        className="mr-1 size-10 shrink-0 rounded-full"
        disabled={pending}
        aria-label={guest.checked ? `Undo ${name}` : `Check in ${name}`}
        onClick={onToggle}
      >
        {guest.checked ? <Check /> : <span className="size-3.5" />}
      </Button>
    </li>
  )
}
