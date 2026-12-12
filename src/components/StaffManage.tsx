import { useEffect, useState, type FormEvent } from "react"
import { ArrowLeft } from "lucide-react"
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
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { SelectField } from "@/components/ui/select-field"
import { apiFetch } from "@/lib/api"
import type { Session } from "@/lib/auth"
import type { StaffMember } from "@/lib/types"

type StaffManageProps = {
  session: Session
  onBack: () => void
  onUnauthorized: () => void
}

export function StaffManage({ session, onBack, onUnauthorized }: StaffManageProps) {
  const [staff, setStaff] = useState<StaffMember[]>([])
  const [name, setName] = useState("")
  const [pin, setPin] = useState("")
  const [confirmPin, setConfirmPin] = useState("")
  const [privilege, setPrivilege] = useState<"staff" | "admin">("staff")
  const [status, setStatus] = useState("")
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)
  const [pendingCreate, setPendingCreate] = useState(false)

  async function load() {
    try {
      const payload = await apiFetch("/api/staff")
      setStaff(Array.isArray(payload.staff) ? payload.staff : [])
    } catch (err) {
      const message = err instanceof Error ? err.message : "Could not load staff."
      if (message.includes("Sign in")) onUnauthorized()
      setError(message)
    }
  }

  useEffect(() => {
    void load()
  }, [])

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    setError("")
    setStatus("")

    const trimmedName = name.trim()
    const trimmedPin = pin.trim()
    if (!trimmedName || !trimmedPin) {
      setError("Name and PIN are required.")
      return
    }
    if (!/^\d{4,8}$/.test(trimmedPin)) {
      setError("PIN must be 4–8 digits.")
      return
    }
    if (trimmedPin !== confirmPin.trim()) {
      setError("PIN confirmation does not match.")
      return
    }

    setBusy(true)
    try {
      const check = await apiFetch("/api/staff/check-pin", {
        method: "POST",
        body: JSON.stringify({ pin: trimmedPin }),
      })
      if (!check.available) {
        setError("That PIN is already assigned. Choose a unique PIN.")
        return
      }
      setPendingCreate(true)
    } catch (err) {
      const message = err instanceof Error ? err.message : "Could not verify PIN uniqueness."
      if (message.includes("Sign in") || message.includes("Only admins")) onUnauthorized()
      setError(message)
    } finally {
      setBusy(false)
    }
  }

  async function createStaff() {
    setBusy(true)
    setError("")
    setStatus("")
    try {
      await apiFetch("/api/staff", {
        method: "POST",
        body: JSON.stringify({ name: name.trim(), pin: pin.trim(), privilege }),
      })
      setStatus(`Added ${name.trim()} as ${privilege}. PIN is unique and saved.`)
      setName("")
      setPin("")
      setConfirmPin("")
      setPrivilege("staff")
      setPendingCreate(false)
      await load()
    } catch (err) {
      const message = err instanceof Error ? err.message : "Could not add staff."
      if (message.includes("Sign in") || message.includes("Only admins")) onUnauthorized()
      if (message.toLowerCase().includes("pin")) {
        setError("That PIN is already assigned. Choose a unique PIN.")
      } else {
        setError(message)
      }
      setPendingCreate(false)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-2xl flex-col px-4 py-6">
      <div className="flex items-center gap-3">
        <Button type="button" variant="outline" size="sm" onClick={onBack}>
          <ArrowLeft />
          Back
        </Button>
        <div className="min-w-0">
          <p className="text-xs text-muted-foreground">Signed in as {session.name}</p>
          <h1 className="text-xl font-medium tracking-tight">Staff allowlist</h1>
        </div>
      </div>

      <p className="mt-3 text-sm text-muted-foreground">
        New people are written to the Google Sheet columns NAME, PIN, PRIVILEGE. Each PIN must be
        unique.
      </p>

      <form onSubmit={submit} className="mt-6 space-y-4 rounded-2xl border p-4">
        <h2 className="text-sm font-medium">Add staff</h2>
        <div className="space-y-2">
          <Label htmlFor="staff-name">Name</Label>
          <Input
            id="staff-name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Full name"
            className="h-10"
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="staff-pin">PIN (4–8 digits, unique)</Label>
          <Input
            id="staff-pin"
            value={pin}
            onChange={(event) => setPin(event.target.value)}
            inputMode="numeric"
            placeholder="e.g. 4821"
            className="h-10 tracking-[0.15em]"
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="staff-pin-confirm">Confirm PIN</Label>
          <Input
            id="staff-pin-confirm"
            value={confirmPin}
            onChange={(event) => setConfirmPin(event.target.value)}
            inputMode="numeric"
            placeholder="Re-enter PIN"
            className="h-10 tracking-[0.15em]"
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="staff-privilege">Privilege</Label>
          <SelectField
            id="staff-privilege"
            value={privilege}
            onChange={(event) => setPrivilege(event.target.value as "staff" | "admin")}
          >
            <option value="staff">staff</option>
            <option value="admin">admin</option>
          </SelectField>
        </div>
        {error ? <p className="text-sm text-red-600 dark:text-red-400">{error}</p> : null}
        {status ? <p className="text-sm text-emerald-700 dark:text-emerald-300">{status}</p> : null}
        <Button type="submit" disabled={busy || !name.trim() || !pin.trim() || !confirmPin.trim()}>
          {busy ? "Checking PIN…" : "Continue"}
        </Button>
      </form>

      <div className="mt-8">
        <h2 className="text-sm font-medium">Current allowlist</h2>
        <ul className="mt-3 divide-y rounded-2xl border">
          {staff.length === 0 ? (
            <li className="px-4 py-8 text-center text-sm text-muted-foreground">No staff yet.</li>
          ) : (
            staff.map((person) => (
              <li key={`${person.row}-${person.name}`} className="flex items-center gap-3 px-4 py-3">
                <span className="min-w-0 flex-1 truncate text-sm font-medium">{person.name}</span>
                <Badge variant="secondary" className="capitalize">
                  {person.privilege}
                </Badge>
              </li>
            ))
          )}
        </ul>
      </div>

      <AlertDialog
        open={pendingCreate}
        onOpenChange={(open) => {
          if (!open) setPendingCreate(false)
        }}
      >
        <AlertDialogContent size="sm">
          <AlertDialogHeader>
            <AlertDialogTitle>Add this person?</AlertDialogTitle>
            <AlertDialogDescription>
              {name.trim()} will be added as {privilege}. PIN {pin.trim()} was checked and is unique
              on the allowlist.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={busy}
              onClick={() => {
                void createStaff()
              }}
            >
              {busy ? "Saving…" : "Add staff"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
