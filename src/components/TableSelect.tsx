import { useEffect, useId, useMemo, useRef, useState } from "react"
import { Check, ChevronsUpDown, Search } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import type { TableGroup } from "@/lib/types"
import { cn } from "@/lib/utils"

type TableSelectProps = {
  tables: TableGroup[]
  value: number | "all" | null
  onChange: (value: number | "all" | null) => void
  allowAll?: boolean
  allLabel?: string
  placeholder?: string
  emptyLabel?: string
  id?: string
  "aria-label"?: string
  className?: string
}

function tableMatches(table: TableGroup, query: string) {
  const needle = query.trim().toLowerCase()
  if (!needle) return true
  return (
    String(table.tableNumber).includes(needle) ||
    table.tableName.toLowerCase().includes(needle) ||
    `table ${table.tableNumber}`.includes(needle)
  )
}

function optionLabel(table: TableGroup) {
  const present = table.guests.filter((guest) => guest.checked).length
  return `Table ${table.tableNumber} · ${table.tableName} (${present}/${table.guests.length})`
}

export function TableSelect({
  tables,
  value,
  onChange,
  allowAll = true,
  allLabel = "All tables",
  placeholder = "Select a table",
  emptyLabel = "No tables match",
  id,
  "aria-label": ariaLabel = "Filter by table",
  className,
}: TableSelectProps) {
  const listId = useId()
  const searchRef = useRef<HTMLInputElement>(null)
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")

  const selectedTable =
    typeof value === "number" ? tables.find((table) => table.tableNumber === value) : null

  const label =
    value === "all" && allowAll
      ? allLabel
      : selectedTable
        ? optionLabel(selectedTable)
        : placeholder

  const filtered = useMemo(() => tables.filter((table) => tableMatches(table, query)), [tables, query])

  useEffect(() => {
    if (!open) {
      setQuery("")
      return
    }
    const frame = window.requestAnimationFrame(() => searchRef.current?.focus())
    return () => window.cancelAnimationFrame(frame)
  }, [open])

  function choose(next: number | "all" | null) {
    onChange(next)
    setOpen(false)
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          id={id}
          type="button"
          variant="outline"
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-label={ariaLabel}
          className={cn(
            "h-11 w-full justify-between rounded-xl border-foreground/10 bg-muted/40 px-3.5 text-left text-base font-normal shadow-[inset_0_1px_0_oklch(1_0_0_/_0.6)] hover:bg-muted/60 md:text-sm",
            !selectedTable && value !== "all" && "text-muted-foreground",
            className,
          )}
        >
          <span className="min-w-0 truncate">{label}</span>
          <ChevronsUpDown className="size-4 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="p-0" onOpenAutoFocus={(event) => event.preventDefault()}>
        <div className="border-b p-2">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              ref={searchRef}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search name or number"
              aria-label="Search tables"
              className="h-9 border-0 bg-muted/50 pl-9 shadow-none focus-visible:ring-0"
            />
          </div>
        </div>
        <ul id={listId} role="listbox" className="max-h-64 overflow-y-auto p-1">
          {allowAll && (!query.trim() || allLabel.toLowerCase().includes(query.trim().toLowerCase())) ? (
            <li>
              <button
                type="button"
                role="option"
                aria-selected={value === "all"}
                className={cn(
                  "flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm hover:bg-muted",
                  value === "all" && "bg-muted",
                )}
                onClick={() => choose("all")}
              >
                <Check className={cn("size-4 shrink-0", value === "all" ? "opacity-100" : "opacity-0")} />
                <span className="min-w-0 flex-1 truncate">{allLabel}</span>
              </button>
            </li>
          ) : null}
          {filtered.length === 0 ? (
            <li className="px-3 py-6 text-center text-sm text-muted-foreground">{emptyLabel}</li>
          ) : (
            filtered.map((table) => {
              const selected = value === table.tableNumber
              return (
                <li key={table.tableNumber}>
                  <button
                    type="button"
                    role="option"
                    aria-selected={selected}
                    className={cn(
                      "flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm hover:bg-muted",
                      selected && "bg-muted",
                    )}
                    onClick={() => choose(table.tableNumber)}
                  >
                    <Check className={cn("size-4 shrink-0", selected ? "opacity-100" : "opacity-0")} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">
                        Table {table.tableNumber} · {table.tableName}
                      </span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {table.guests.filter((guest) => guest.checked).length}/{table.guests.length}{" "}
                        checked in
                      </span>
                    </span>
                  </button>
                </li>
              )
            })
          )}
        </ul>
      </PopoverContent>
    </Popover>
  )
}
