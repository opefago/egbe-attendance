import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { fullName, seatPoint } from "@/lib/guests"
import type { Guest, TableGroup } from "@/lib/types"
import { cn } from "@/lib/utils"

type TablePlanProps = {
  tables: TableGroup[]
  hotTables: Set<number>
  matchedRows: Set<number>
  selectedRow: number | null
  onSelect: (row: number) => void
}

export function TablePlan({ tables, hotTables, matchedRows, selectedRow, onSelect }: TablePlanProps) {
  if (!tables.length) {
    return <p className="p-6 text-sm text-muted-foreground">The guest sheet has not loaded.</p>
  }

  const dim = hotTables.size > 0

  return (
    <div className="grid gap-4 p-4 sm:grid-cols-2">
      {tables.map((table) => {
        const present = table.guests.filter((guest) => guest.checked).length
        const hot = hotTables.has(table.tableNumber)
        return (
          <Card
            id={`table-${table.tableNumber}`}
            key={table.tableNumber}
            className={cn(
              "scroll-mt-4",
              hot && "ring-2 ring-primary",
              dim && !hot && "opacity-40",
            )}
          >
            <CardHeader className="flex-row items-center justify-between">
              <CardTitle>{table.tableName}</CardTitle>
              <Badge variant="secondary">
                {present}/{table.guests.length}
              </Badge>
            </CardHeader>
            <CardContent>
              <div className="relative mx-auto aspect-square w-full max-w-[320px]">
                <div className="absolute top-1/2 left-1/2 flex size-[30%] -translate-x-1/2 -translate-y-1/2 flex-col items-center justify-center rounded-full border bg-muted">
                  <span className="text-2xl leading-none font-medium">{table.tableNumber}</span>
                  <span className="mt-1 text-[10px] tracking-wide text-muted-foreground uppercase">
                    {present}/{table.guests.length}
                  </span>
                </div>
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
        "absolute w-16 -translate-x-1/2 -translate-y-1/2 rounded-full border bg-background px-1 py-1 text-center leading-tight",
        guest.checked && "border-primary bg-primary text-primary-foreground",
        matched && "z-10 ring-2 ring-primary ring-offset-2 ring-offset-background",
        quiet && "opacity-45",
      )}
      style={{ left: `${point.x}%`, top: `${point.y}%` }}
      title={name}
      aria-label={`${name}, ${guest.tableName}${guest.checked ? ", checked in" : ""}`}
      onClick={() => onSelect(guest.row)}
    >
      <span className="block truncate text-[10px] font-medium">{guest.firstName}</span>
      {guest.lastName ? (
        <span className="block truncate text-[9px] opacity-70">{guest.lastName.charAt(0)}.</span>
      ) : null}
    </button>
  )
}
