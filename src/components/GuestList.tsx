import { Check } from "lucide-react"
import { CheckInAudit } from "@/components/CheckInAudit"
import { Button } from "@/components/ui/button"
import { fullName, guestLabel, initials, seatLabel } from "@/lib/guests"
import type { Guest, TableGroup } from "@/lib/types"
import { cn } from "@/lib/utils"

type GuestListProps = {
  groups: TableGroup[]
  allGuests: Guest[]
  showing: number
  query: string
  selectedRow: number | null
  pendingRows: number[]
  allowUndo?: boolean
  onSelect: (row: number) => void
  onToggle: (guest: Guest) => void
}

export function GuestList({
  groups,
  allGuests,
  showing,
  query,
  selectedRow,
  pendingRows,
  allowUndo = true,
  onSelect,
  onToggle,
}: GuestListProps) {
  return (
    <div>
      <div className="flex items-baseline justify-between border-b bg-background px-4 py-3 lg:sticky lg:top-0 lg:z-10">
        <h2 className="text-base font-medium">Guests</h2>
        <p className="text-xs text-muted-foreground">{showing} showing</p>
      </div>
      {groups.length === 0 ? (
        <p className="px-4 py-8 text-center text-sm text-muted-foreground">
          {query.trim() ? "No one matches that search." : "No guests in this filter."}
        </p>
      ) : (
        <div className="flex flex-col gap-4 p-3">
          {groups.map((group) => {
            const everyone = allGuests.filter((guest) => guest.tableNumber === group.tableNumber)
            const present = everyone.filter((guest) => guest.checked).length
            return (
              <section key={group.tableNumber}>
                <h3 className="mb-1 flex items-center justify-between px-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
                  <span>{group.tableName}</span>
                  <span>
                    {present}/{everyone.length}
                  </span>
                </h3>
                <ul className="flex flex-col">
                  {group.guests.map((guest) => {
                    const name = fullName(guest)
                    const selected = guest.row === selectedRow
                    return (
                      <li
                        id={`guest-${guest.row}`}
                        key={guest.row}
                        className={cn(
                          "flex items-center gap-1 rounded-lg",
                          guest.checked && "bg-muted",
                          selected && "ring-1 ring-foreground/15",
                        )}
                      >
                        <button
                          type="button"
                          className="flex min-w-0 flex-1 items-center gap-3 rounded-lg px-2 py-2 text-left hover:bg-muted"
                          onClick={() => onSelect(guest.row)}
                        >
                          <span className="flex size-9 shrink-0 flex-col items-center justify-center rounded-full bg-secondary text-[10px] leading-none font-medium">
                            <span className="text-[9px] text-muted-foreground">S{guest.seatNumber}</span>
                            <span className="mt-0.5 text-[11px]">{initials(guest)}</span>
                          </span>
                          <span className="min-w-0">
                            <span className="block truncate text-sm font-medium">
                              {name || seatLabel(guest)}
                            </span>
                            <span className="block truncate text-xs text-muted-foreground">
                              {seatLabel(guest)} · {guest.tableName}
                            </span>
                            <CheckInAudit guest={guest} />
                            {selected ? (
                              <span className="block truncate text-xs text-muted-foreground">{guest.email}</span>
                            ) : null}
                          </span>
                        </button>
                        {guest.checked && !allowUndo ? (
                          <span
                            className="mr-1 flex size-11 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-white"
                            aria-label={`${guestLabel(guest)} checked in`}
                          >
                            <Check />
                          </span>
                        ) : (
                          <Button
                            type="button"
                            size="icon-lg"
                            variant={guest.checked ? "default" : "outline"}
                            className="mr-1 size-11 shrink-0 rounded-full"
                            aria-pressed={guest.checked}
                            aria-label={
                              guest.checked
                                ? `Undo check-in for ${guestLabel(guest)}`
                                : `Check in ${guestLabel(guest)}`
                            }
                            disabled={pendingRows.includes(guest.row)}
                            onClick={() => onToggle(guest)}
                          >
                            {guest.checked ? <Check /> : <span className="size-4" />}
                          </Button>
                        )}
                      </li>
                    )
                  })}
                </ul>
              </section>
            )
          })}
        </div>
      )}
    </div>
  )
}
