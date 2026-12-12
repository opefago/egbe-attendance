import { useState, type Dispatch, type SetStateAction } from "react"
import { ApiError, apiFetch } from "@/lib/api"
import { guestLabel, writeLocalChecks } from "@/lib/guests"
import type { Guest, SheetSource } from "@/lib/types"

type UseCheckInArgs = {
  guests: Guest[]
  setGuests: Dispatch<SetStateAction<Guest[]>>
  source: SheetSource
  setStatus: (status: string) => void
  actorName: string
  onUnauthorized: () => void
}

export function useCheckIn({
  guests,
  setGuests,
  source,
  setStatus,
  actorName,
  onUnauthorized,
}: UseCheckInArgs) {
  const [pendingRows, setPendingRows] = useState<number[]>([])
  const [confirmAction, setConfirmAction] = useState<{ guest: Guest; checked: boolean } | null>(null)

  function requestCheck(guest: Guest, checked: boolean) {
    if (pendingRows.includes(guest.row)) return
    setConfirmAction({ guest, checked })
  }

  async function setChecked(guest: Guest, checked: boolean) {
    if (pendingRows.includes(guest.row)) return
    const previous = guests
    const next = guests.map((item) =>
      item.row === guest.row
        ? { ...item, checked, checkedBy: checked ? actorName : "" }
        : item,
    )
    setPendingRows((rows) => [...rows, guest.row])
    setGuests(next)
    try {
      if (source !== "api") {
        writeLocalChecks(next)
        setStatus("Saved on this phone. Google Sheets was not updated.")
        return
      }
      await apiFetch("/api/checkin", {
        method: "POST",
        body: JSON.stringify({ row: guest.row, checked }),
      })
      setStatus(
        checked
          ? `Saved ${guestLabel(guest)} to Google Sheets (by ${actorName})`
          : `Cleared ${guestLabel(guest)} on Google Sheets`,
      )
    } catch (error) {
      setGuests(previous)
      if (error instanceof ApiError && error.status === 401) {
        onUnauthorized()
        return
      }
      setStatus(error instanceof Error ? error.message : "Google Sheets did not update.")
    } finally {
      setPendingRows((rows) => rows.filter((row) => row !== guest.row))
    }
  }

  function confirmPending() {
    if (!confirmAction) return
    const { guest, checked } = confirmAction
    setConfirmAction(null)
    void setChecked(guest, checked)
  }

  return {
    pendingRows,
    confirmAction,
    setConfirmAction,
    requestCheck,
    confirmPending,
  }
}
