import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { guestLabel } from "@/lib/guests"
import type { Guest } from "@/lib/types"

type CheckInConfirmProps = {
  action: { guest: Guest; checked: boolean } | null
  onOpenChange: (open: boolean) => void
  onConfirm: () => void
}

export function CheckInConfirm({ action, onOpenChange, onConfirm }: CheckInConfirmProps) {
  return (
    <AlertDialog
      open={action != null}
      onOpenChange={(open) => {
        if (!open) onOpenChange(false)
      }}
    >
      <AlertDialogContent size="sm">
        <AlertDialogHeader>
          <AlertDialogTitle>{action?.checked ? "Check in this seat?" : "Undo check-in?"}</AlertDialogTitle>
          <AlertDialogDescription>
            {action
              ? action.checked
                ? `Mark ${guestLabel(action.guest)} at ${action.guest.tableName} as arrived.`
                : `Clear check-in for ${guestLabel(action.guest)} at ${action.guest.tableName}. This undo is logged to the guest audit trail.`
              : null}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction
            variant={action?.checked ? "default" : "destructive"}
            onClick={onConfirm}
          >
            {action?.checked ? "Check in" : "Undo"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
