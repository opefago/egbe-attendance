import * as React from "react"
import { ChevronDown } from "lucide-react"
import { cn } from "@/lib/utils"

function SelectField({ className, children, ...props }: React.ComponentProps<"select">) {
  return (
    <div className="relative">
      <select
        data-slot="select-field"
        className={cn(
          "h-11 w-full appearance-none rounded-xl border border-foreground/10 bg-muted/40 py-2 pr-10 pl-3.5 text-base shadow-[inset_0_1px_0_oklch(1_0_0_/_0.6)] outline-none transition-[border-color,box-shadow,background-color]",
          "placeholder:text-muted-foreground",
          "hover:bg-muted/60",
          "focus-visible:border-foreground/25 focus-visible:bg-background focus-visible:ring-3 focus-visible:ring-foreground/10",
          "disabled:cursor-not-allowed disabled:opacity-50",
          "md:text-sm",
          className,
        )}
        {...props}
      >
        {children}
      </select>
      <ChevronDown
        aria-hidden
        className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted-foreground"
      />
    </div>
  )
}

export { SelectField }
