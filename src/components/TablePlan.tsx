import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { fullName, guestLabel, seatPoint } from "@/lib/guests"
import type { Guest, TableGroup } from "@/lib/types"
import { cn } from "@/lib/utils"

type TablePlanProps = {
  tables: TableGroup[]
  hotTables: Set<number>
  matchedRows: Set<number>
  selectedRow: number | null
  onSelect: (row: number) => void
  onTableOpen?: (tableNumber: number) => void
}

export function TablePlan({
  tables,
  hotTables,
  matchedRows,
  selectedRow,
  onSelect,
  onTableOpen,
}: TablePlanProps) {
  if (!tables.length) {
    return <p className="p-6 text-sm text-muted-foreground">The guest sheet has not loaded.</p>
  }

  const dim = hotTables.size > 0

  return (
    <div className="grid gap-5 p-4 sm:grid-cols-2 xl:grid-cols-3">
      {tables.map((table) => {
        const present = table.guests.filter((guest) => guest.checked).length
        const hot = hotTables.has(table.tableNumber)
        const full = present > 0 && present === table.guests.length
        return (
          <Card
            id={`table-${table.tableNumber}`}
            key={table.tableNumber}
            className={cn(
              "scroll-mt-4 transition-[opacity,box-shadow,transform] duration-300",
              hot && "z-[1] scale-[1.01] shadow-md ring-2 ring-foreground/20",
              dim && !hot && "opacity-35",
            )}
          >
            <CardHeader className="flex-row items-start justify-between gap-3 border-b border-foreground/5 pb-3">
              <button
                type="button"
                className="min-w-0 flex-1 rounded-md text-left hover:opacity-80"
                onClick={() => onTableOpen?.(table.tableNumber)}
              >
                <CardTitle className="text-[0.95rem] leading-snug tracking-tight">
                  {table.tableName}
                </CardTitle>
                <p className="mt-1 text-[11px] text-muted-foreground">Open table details</p>
              </button>
              <Badge
                variant="secondary"
                className={cn(
                  "shrink-0 tabular-nums",
                  full && "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
                  present > 0 && !full && "bg-amber-500/15 text-amber-800 dark:text-amber-200",
                )}
              >
                {present}/{table.guests.length}
              </Badge>
            </CardHeader>
            <CardContent>
              <div className="relative mx-auto aspect-square w-full max-w-[320px]">
                <div
                  aria-hidden
                  className="pointer-events-none absolute inset-[8%] rounded-full bg-[radial-gradient(circle_at_center,oklch(0.96_0.01_85)_0%,transparent_70%)] dark:bg-[radial-gradient(circle_at_center,oklch(0.28_0.01_85)_0%,transparent_70%)]"
                />
                <button
                  type="button"
                  className="absolute top-1/2 left-1/2 flex size-[32%] -translate-x-1/2 -translate-y-1/2 flex-col items-center justify-center rounded-full border border-foreground/10 bg-gradient-to-b from-muted to-muted/70 shadow-[inset_0_1px_0_oklch(1_0_0_/_0.55),0_8px_20px_-12px_oklch(0_0_0_/_0.35)] transition hover:scale-[1.03]"
                  aria-label={`Open details for ${table.tableName}`}
                  onClick={() => onTableOpen?.(table.tableNumber)}
                >
                  <span className="text-[0.65rem] tracking-[0.18em] text-muted-foreground uppercase">
                    Table
                  </span>
                  <span className="text-2xl leading-none font-medium tracking-tight">
                    {table.tableNumber}
                  </span>
                  <span className="mt-1 text-[10px] tabular-nums text-muted-foreground">
                    {present}/{table.guests.length}
                  </span>
                </button>
                {table.guests.map((guest, index) => (
                  <Seat
                    key={guest.row}
                    guest={guest}
                    index={index}
                    count={table.guests.length}
                    matched={matchedRows.has(guest.row) || guest.row === selectedRow}
                    quiet={hot && !matchedRows.has(guest.row) && guest.row !== selectedRow}
                    onSelect={onSelect}
                  />
                ))}
              </div>
            </CardContent>
          </Card>
        )
      })}
    </div>
  )
}

function Seat({
  guest,
  index,
  count,
  matched,
  quiet,
  onSelect,
}: {
  guest: Guest
  index: number
  count: number
  matched: boolean
  quiet: boolean
  onSelect: (row: number) => void
}) {
  const point = seatPoint(index, count)
  const name = fullName(guest)
  return (
    <button
      type="button"
      className={cn(
        "absolute w-[4.25rem] -translate-x-1/2 -translate-y-1/2 rounded-full border border-foreground/10 bg-background/95 px-1 py-1.5 text-center leading-tight shadow-sm backdrop-blur-sm transition-[transform,box-shadow,background-color,border-color,opacity] duration-200 hover:z-10 hover:scale-105 hover:shadow-md",
        guest.checked &&
          "border-emerald-600/40 bg-emerald-600 text-white shadow-emerald-700/20 hover:bg-emerald-600",
        matched && "z-10 scale-105 ring-2 ring-foreground/25 ring-offset-2 ring-offset-background",
        quiet && "opacity-40",
      )}
      style={{ left: `${point.x}%`, top: `${point.y}%` }}
      title={guestLabel(guest)}
      aria-label={`${guestLabel(guest)}, ${guest.tableName}${guest.checked ? ", checked in" : ""}`}
      onClick={() => onSelect(guest.row)}
    >
      <span className="block text-[11px] font-semibold tracking-tight">S{guest.seatNumber}</span>
      <span
        className={cn(
          "mt-0.5 block truncate text-[9px] font-medium",
          guest.checked ? "opacity-90" : "opacity-70",
        )}
      >
        {name || "Guest"}
      </span>
    </button>
  )
}
