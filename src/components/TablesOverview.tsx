import { useMemo, useState } from "react"
import { ArrowLeft, RefreshCw, Search } from "lucide-react"
import { CheckInConfirm } from "@/components/CheckInConfirm"
import { TableDetail } from "@/components/TableDetail"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Progress } from "@/components/ui/progress"
import { SelectField } from "@/components/ui/select-field"
import { useCheckIn } from "@/hooks/useCheckIn"
import { useRoster } from "@/hooks/useRoster"
import { ApiError } from "@/lib/api"
import type { Session } from "@/lib/auth"
import { groupByTable, tableIsFull } from "@/lib/guests"
import type { TableGroup } from "@/lib/types"
import { cn } from "@/lib/utils"

type TableStatus = "all" | "full" | "available"

type TablesOverviewProps = {
  session: Session
  onBack: () => void
  onUnauthorized: () => void
}

export function TablesOverview({ session, onBack, onUnauthorized }: TablesOverviewProps) {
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
  const [tableStatus, setTableStatus] = useState<TableStatus>("all")
  const [openTable, setOpenTable] = useState<number | null>(null)
  const [refreshing, setRefreshing] = useState(false)

  const tables = groupByTable(guests)
  const fullTableCount = tables.filter((table) => tableIsFull(table.guests)).length
  const availableTableCount = tables.length - fullTableCount

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return tables.filter((table) => {
      const full = tableIsFull(table.guests)
      if (tableStatus === "full" && !full) return false
      if (tableStatus === "available" && full) return false
      if (!needle) return true
      const haystack = `${table.tableNumber} ${table.tableName}`.toLowerCase()
      return haystack.includes(needle)
    })
  }, [tables, tableStatus, query])

  const detailTable = useMemo(() => {
    if (openTable == null) return null
    return tables.find((table) => table.tableNumber === openTable) ?? null
  }, [tables, openTable])

  const filters: { id: TableStatus; label: string; count: number }[] = [
    { id: "all", label: "All", count: tables.length },
    { id: "full", label: "Full", count: fullTableCount },
    { id: "available", label: "Open", count: availableTableCount },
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
            <h1 className="text-xl font-medium tracking-tight">Tables</h1>
          </div>
          <Button type="button" variant="outline" size="sm" onClick={() => void refresh()} disabled={refreshing}>
            <RefreshCw className={cn(refreshing && "animate-spin")} />
          </Button>
        </div>

        <p className="mt-2 text-xs text-muted-foreground">Table fill from Google Sheets</p>

        <div className="mt-3 relative">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search table name or number"
            className="pl-10"
          />
        </div>

        <div className="mt-2 flex flex-wrap gap-2">
          {filters.map((item) => (
            <Button
              key={item.id}
              type="button"
              size="sm"
              variant={tableStatus === item.id ? "default" : "outline"}
              aria-pressed={tableStatus === item.id}
              onClick={() => setTableStatus(item.id)}
            >
              {item.label} {item.count}
            </Button>
          ))}
        </div>

        <div className="mt-2">
          <SelectField
            value={openTable == null ? "" : String(openTable)}
            onChange={(event) => {
              const value = event.target.value
              setOpenTable(value ? Number(value) : null)
            }}
            aria-label="Jump to table"
          >
            <option value="">Jump to a table…</option>
            {visible.map((table) => {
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
          {visible.length} tables · {status}
        </p>
      </header>

      <main className="flex flex-col gap-3 px-4 py-4 pb-8">
        {visible.length === 0 ? (
          <p className="py-12 text-center text-sm text-muted-foreground">No tables match these filters.</p>
        ) : (
          visible.map((table) => (
            <TableCard key={table.tableNumber} table={table} onOpen={() => setOpenTable(table.tableNumber)} />
          ))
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

function TableCard({ table, onOpen }: { table: TableGroup; onOpen: () => void }) {
  const present = table.guests.filter((guest) => guest.checked).length
  const total = table.guests.length
  const progress = total ? (present / total) * 100 : 0
  const full = tableIsFull(table.guests)
  const waiting = total - present

  return (
    <button
      type="button"
      onClick={onOpen}
      className={cn(
        "rounded-2xl border bg-card p-4 text-left shadow-sm transition hover:bg-muted/30",
        full && "border-emerald-600/25 bg-emerald-500/5",
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] tracking-wide text-muted-foreground uppercase">
            Table {table.tableNumber}
          </p>
          <h2 className="mt-0.5 truncate text-base font-medium leading-snug">{table.tableName}</h2>
        </div>
        <span
          className={cn(
            "shrink-0 rounded-full px-2.5 py-1 text-[10px] font-medium tracking-wide uppercase",
            full
              ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
              : "bg-amber-500/15 text-amber-800 dark:text-amber-200",
          )}
        >
          {full ? "Full" : "Open"}
        </span>
      </div>

      <Progress value={progress} className="mt-3" aria-label={`${present} of ${total} checked in`} />

      <div className="mt-3 grid grid-cols-3 gap-2 text-center">
        <Metric label="Seats" value={String(total)} />
        <Metric label="In" value={String(present)} tone="ok" />
        <Metric label="Wait" value={String(waiting)} tone={waiting ? "warn" : undefined} />
      </div>
    </button>
  )
}

function Metric({
  label,
  value,
  tone,
}: {
  label: string
  value: string
  tone?: "ok" | "warn"
}) {
  return (
    <div className="rounded-xl bg-muted/40 px-2 py-2">
      <p className="text-[10px] tracking-wide text-muted-foreground uppercase">{label}</p>
      <p
        className={cn(
          "mt-0.5 text-lg font-medium tabular-nums",
          tone === "ok" && "text-emerald-700 dark:text-emerald-300",
          tone === "warn" && "text-amber-800 dark:text-amber-200",
        )}
      >
        {value}
      </p>
    </div>
  )
}
