import { Check } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Progress } from "@/components/ui/progress"
import { fullName, initials, seatLabel } from "@/lib/guests"
import type { Guest, TableGroup } from "@/lib/types"
import { cn } from "@/lib/utils"

type TableDetailProps = {
  table: TableGroup | null
  pendingRows: number[]
  canCheckIn: boolean
  onClose: () => void
  onToggle?: (guest: Guest) => void
}

export function TableDetail({ table, pendingRows, canCheckIn, onClose, onToggle }: TableDetailProps) {
  const present = table ? table.guests.filter((guest) => guest.checked).length : 0
  const total = table?.guests.length ?? 0
  const progress = total ? (present / total) * 100 : 0

  return (
    <Dialog open={table != null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="flex max-h-[85dvh] flex-col gap-0 overflow-hidden p-0 sm:max-w-lg">
        {table ? (
          <>
            <DialogHeader className="border-b px-5 py-4 text-left">
              <DialogTitle className="pr-8 text-lg leading-snug">{table.tableName}</DialogTitle>
              <DialogDescription>
                Table {table.tableNumber} · {present} of {total} checked in
              </DialogDescription>
              <Progress value={progress} className="mt-3" aria-label="Table check-in progress" />
            </DialogHeader>
            <ul className="min-h-0 flex-1 overflow-y-auto p-2">
              {table.guests.map((guest) => {
                const name = fullName(guest)
                return (
                  <li
                    key={guest.row}
                    className={cn(
                      "flex items-center gap-2 rounded-lg px-2 py-2",
                      guest.checked && "bg-emerald-500/10",
                    )}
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
                        {guest.checked ? " · in" : " · waiting"}
                      </span>
                      {guest.checked && guest.checkedBy ? (
                        <span className="block truncate text-xs text-muted-foreground">
                          by {guest.checkedBy}
                        </span>
                      ) : null}
                    </span>
                    {canCheckIn && onToggle ? (
                      <Button
                        type="button"
                        size="icon"
                        variant={guest.checked ? "default" : "outline"}
                        className="size-10 shrink-0 rounded-full"
                        disabled={pendingRows.includes(guest.row)}
                        aria-label={guest.checked ? `Undo ${name}` : `Check in ${name}`}
                        onClick={() => onToggle(guest)}
                      >
                        {guest.checked ? <Check /> : <span className="size-3.5" />}
                      </Button>
                    ) : (
                      <span
                        className={cn(
                          "rounded-full px-2 py-1 text-[10px] font-medium tracking-wide uppercase",
                          guest.checked
                            ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                            : "bg-muted text-muted-foreground",
                        )}
                      >
                        {guest.checked ? "In" : "Wait"}
                      </span>
                    )}
                  </li>
                )
              })}
            </ul>
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  )
}
