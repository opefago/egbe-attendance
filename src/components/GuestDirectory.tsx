import { useMemo, useState } from "react"
import { ArrowLeft, Check, RefreshCw, Search } from "lucide-react"
import { CheckInConfirm } from "@/components/CheckInConfirm"
import { TableDetail } from "@/components/TableDetail"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { SelectField } from "@/components/ui/select-field"
import { useCheckIn } from "@/hooks/useCheckIn"
import { useRoster } from "@/hooks/useRoster"
import { ApiError } from "@/lib/api"
import type { Session } from "@/lib/auth"
import {
  filterGuests,
  fullName,
  groupByTable,
  initials,
  seatLabel,
} from "@/lib/guests"
import type { Filter, Guest } from "@/lib/types"
import { cn } from "@/lib/utils"

type GuestDirectoryProps = {
  session: Session
  onBack: () => void
  onUnauthorized: () => void
}

export function GuestDirectory({ session, onBack, onUnauthorized }: GuestDirectoryProps) {
  const { guests, setGuests, source, status, setStatus, reload } = useRoster(
    true,
    15000,
    onUnauthorized,
  )
  const { pendingRows, confirmAction, setConfirmAction, requestCheck, confirmPending } = useCheckIn({
    guests,
    setGuests,
    source,
    setStatus,
    actorName: session.name,
    onUnauthorized,
  })
  const [query, setQuery] = useState("")
  const [filter, setFilter] = useState<Filter>("all")
  const [tableNumber, setTableNumber] = useState<number | "all">("all")
  const [openTable, setOpenTable] = useState<number | null>(null)
  const [refreshing, setRefreshing] = useState(false)

  const tables = groupByTable(guests)
  const checkedCount = guests.filter((guest) => guest.checked).length
  const waitingCount = guests.length - checkedCount

  const visible = useMemo(
    () =>
      filterGuests(guests, {
        query,
        filter,
        tableNumber: tableNumber === "all" ? null : tableNumber,
      }),
    [guests, query, filter, tableNumber],
  )

  const grouped = useMemo(() => groupByTable(visible), [visible])
  const detailTable = useMemo(() => {
    if (openTable == null) return null
    const guestsAtTable = guests
      .filter((guest) => guest.tableNumber === openTable)
      .sort((a, b) => a.seatNumber - b.seatNumber || a.row - b.row)
    if (!guestsAtTable.length) return null
    return {
      tableNumber: openTable,
      tableName: guestsAtTable[0].tableName,
      guests: guestsAtTable,
    }
  }, [guests, openTable])

  const guestFilters: { id: Filter; label: string; count: number }[] = [
    { id: "all", label: "All", count: guests.length },
    { id: "in", label: "Checked in", count: checkedCount },
    { id: "waiting", label: "Waiting", count: waitingCount },
  ]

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

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-2xl flex-col">
      <header className="sticky top-0 z-20 border-b bg-background px-4 py-3">
        <div className="flex items-center gap-3">
          <Button type="button" variant="outline" size="sm" onClick={onBack}>
            <ArrowLeft />
            Back
          </Button>
          <div className="min-w-0 flex-1">
            <p className="text-xs text-muted-foreground">Admin · {session.name}</p>
            <h1 className="text-xl font-medium tracking-tight">Attendance list</h1>
          </div>
          <Button type="button" variant="outline" size="sm" onClick={() => void refresh()} disabled={refreshing}>
            <RefreshCw className={cn(refreshing && "animate-spin")} />
          </Button>
        </div>

        <p className="mt-2 text-xs text-muted-foreground">
          Live from Google Sheets · refreshes automatically
        </p>

        <div className="mt-3 relative">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search name, seat, table, or checked-by"
            className="pl-10"
          />
        </div>

        <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label="Guest status">
          {guestFilters.map((item) => (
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
          <label htmlFor="table-filter" className="sr-only">
            Filter by table
          </label>
          <SelectField
            id="table-filter"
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

        <p className="mt-2 text-xs text-muted-foreground">
          {visible.length} showing · {status}
        </p>
      </header>

      <main className="flex-1 px-2 pb-8">
        {grouped.length === 0 ? (
          <p className="px-2 py-12 text-center text-sm text-muted-foreground">
            No guests match these filters.
          </p>
        ) : (
          grouped.map((group) => {
            const everyone = guests.filter((guest) => guest.tableNumber === group.tableNumber)
            const present = everyone.filter((guest) => guest.checked).length
            return (
              <section key={group.tableNumber} className="mt-4">
                <button
                  type="button"
                  className="mb-1 flex w-full items-center justify-between rounded-lg px-2 py-1 text-left hover:bg-muted"
                  onClick={() => setOpenTable(group.tableNumber)}
                >
                  <span className="min-w-0">
                    <span className="block truncate text-xs font-medium tracking-wide text-muted-foreground uppercase">
                      Table {group.tableNumber}
                    </span>
                    <span className="block truncate text-sm font-medium">{group.tableName}</span>
                  </span>
                  <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                    {present}/{everyone.length}
                  </span>
                </button>
                <ul className="rounded-2xl border bg-card">
                  {group.guests.map((guest, index) => (
                    <GuestRow
                      key={guest.row}
                      guest={guest}
                      bordered={index < group.guests.length - 1}
                      pending={pendingRows.includes(guest.row)}
                      onOpen={() => setOpenTable(guest.tableNumber)}
                      onToggle={() => requestCheck(guest, !guest.checked)}
                    />
                  ))}
                </ul>
              </section>
            )
          })
        )}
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

function GuestRow({
  guest,
  bordered,
  pending,
  onOpen,
  onToggle,
}: {
  guest: Guest
  bordered: boolean
  pending: boolean
  onOpen: () => void
  onToggle: () => void
}) {
  const name = fullName(guest)
  return (
    <li className={cn("flex items-center gap-1", bordered && "border-b", guest.checked && "bg-emerald-500/5")}>
      <button
        type="button"
        onClick={onOpen}
        className="flex min-w-0 flex-1 items-center gap-3 px-3 py-3 text-left hover:bg-muted/60"
      >
        <span className="flex size-10 shrink-0 flex-col items-center justify-center rounded-full bg-muted text-[10px] leading-none font-medium">
          <span className="text-[9px] text-muted-foreground">S{guest.seatNumber}</span>
          <span className="mt-0.5 text-[11px]">{initials(guest)}</span>
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium">{name || seatLabel(guest)}</span>
          <span className="block truncate text-xs text-muted-foreground">
            {seatLabel(guest)}
            {guest.email ? ` · ${guest.email}` : ""}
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
        className="mr-2 size-10 shrink-0 rounded-full"
        disabled={pending}
        aria-label={guest.checked ? `Undo ${name}` : `Check in ${name}`}
        onClick={onToggle}
      >
        {guest.checked ? <Check /> : <span className="size-3.5" />}
      </Button>
    </li>
  )
}
