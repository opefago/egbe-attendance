import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip"
import type { AuditEvent, Guest } from "@/lib/types"
import { cn } from "@/lib/utils"

function formatAuditTime(at: string) {
  if (!at) return "Earlier"
  const date = new Date(at)
  if (Number.isNaN(date.getTime())) return at
  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  })
}

function eventLabel(event: AuditEvent) {
  return event.action === "checkin" ? "Checked in" : "Undone"
}

export function auditSummary(guest: Guest) {
  if (guest.checked && guest.checkedBy) return `Checked in by ${guest.checkedBy}`
  const lastUndo = [...guest.audit].reverse().find((event) => event.action === "undo")
  if (lastUndo) return `Cleared by ${lastUndo.by}`
  return null
}

type CheckInAuditProps = {
  guest: Guest
  className?: string
}

export function CheckInAudit({ guest, className }: CheckInAuditProps) {
  const summary = auditSummary(guest)
  if (!summary) return null

  const events = guest.audit.length
    ? guest.audit
    : guest.checked && guest.checkedBy
      ? [{ at: "", action: "checkin" as const, by: guest.checkedBy }]
      : []

  if (!events.length) {
    return <span className={cn("block truncate text-xs text-muted-foreground", className)}>{summary}</span>
  }

  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            className={cn(
              "block max-w-full truncate text-left text-xs text-muted-foreground underline decoration-dotted underline-offset-2 hover:text-foreground",
              className,
            )}
            onClick={(event) => event.stopPropagation()}
          >
            {summary}
          </button>
        </TooltipTrigger>
        <TooltipContent side="top" align="start" className="p-0">
          <div className="min-w-[12rem] px-3 py-2">
            <p className="mb-1.5 text-[10px] font-medium tracking-wide text-background/70 uppercase">
              Check-in history
            </p>
            <ol className="space-y-1.5">
              {[...events].reverse().map((event, index) => (
                <li key={`${event.at}-${event.action}-${event.by}-${index}`} className="leading-snug">
                  <span className="font-medium">{eventLabel(event)}</span>
                  <span className="text-background/80"> by {event.by}</span>
                  <span className="mt-0.5 block text-[10px] text-background/60">
                    {formatAuditTime(event.at)}
                  </span>
                </li>
              ))}
            </ol>
          </div>
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  )
}
