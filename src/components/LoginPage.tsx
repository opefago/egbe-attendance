import { useEffect, useState, type FormEvent } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { apiFetch } from "@/lib/api"
import { writeSession, type Role, type Session } from "@/lib/auth"

type LoginPageProps = {
  onSignedIn: (session: Session) => void
}

export function LoginPage({ onSignedIn }: LoginPageProps) {
  const [pin, setPin] = useState("")
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)
  const [needsBootstrap, setNeedsBootstrap] = useState(false)
  const [bootName, setBootName] = useState("")
  const [bootPin, setBootPin] = useState("")
  const [bootBusy, setBootBusy] = useState(false)

  useEffect(() => {
    async function probe() {
      try {
        const payload = await fetch("/api/staff/status", { cache: "no-store" }).then((res) => res.json())
        setNeedsBootstrap(Boolean(payload.empty))
      } catch {
        setNeedsBootstrap(false)
      }
    }
    void probe()
  }, [])

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!pin.trim() || busy) return
    setBusy(true)
    setError("")
    try {
      const payload = await apiFetch("/api/login", {
        method: "POST",
        body: JSON.stringify({ pin: pin.trim() }),
      })
      const session: Session = {
        token: String(payload.token),
        role: payload.role as Role,
        name: String(payload.name),
        expiresAt: String(payload.expiresAt),
      }
      writeSession(session)
      onSignedIn(session)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not sign in.")
    } finally {
      setBusy(false)
    }
  }

  async function createFirstAdmin(event: FormEvent) {
    event.preventDefault()
    if (bootBusy) return
    setBootBusy(true)
    setError("")
    try {
      await apiFetch("/api/staff", {
        method: "POST",
        body: JSON.stringify({
          name: bootName.trim(),
          pin: bootPin.trim(),
          privilege: "admin",
        }),
      })
      const payload = await apiFetch("/api/login", {
        method: "POST",
        body: JSON.stringify({ pin: bootPin.trim() }),
      })
      const session: Session = {
        token: String(payload.token),
        role: payload.role as Role,
        name: String(payload.name),
        expiresAt: String(payload.expiresAt),
      }
      writeSession(session)
      onSignedIn(session)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create the first admin.")
    } finally {
      setBootBusy(false)
    }
  }

  return (
    <div className="flex min-h-dvh items-center justify-center bg-[radial-gradient(circle_at_top,oklch(0.97_0.01_85),transparent_55%)] px-4">
      <div className="w-full max-w-sm rounded-2xl border border-foreground/10 bg-background/95 p-6 shadow-sm">
        <p className="text-xs tracking-wide text-muted-foreground uppercase">Egbe attendance</p>
        <h1 className="mt-1 text-2xl font-medium tracking-tight">
          {needsBootstrap ? "Create first admin" : "Sign in with PIN"}
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {needsBootstrap
            ? "The allowlist sheet is empty. Add the first admin, then you can invite staff."
            : "Your PIN must exist on the staff allowlist sheet."}
        </p>

        {needsBootstrap ? (
          <form onSubmit={createFirstAdmin} className="mt-6 space-y-4">
            <div className="space-y-2">
              <Label htmlFor="boot-name">Name</Label>
              <Input
                id="boot-name"
                value={bootName}
                onChange={(event) => setBootName(event.target.value)}
                placeholder="Your name"
                className="h-11"
                autoFocus
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="boot-pin">PIN (4–8 digits)</Label>
              <Input
                id="boot-pin"
                type="password"
                inputMode="numeric"
                value={bootPin}
                onChange={(event) => setBootPin(event.target.value)}
                placeholder="••••"
                className="h-11 tracking-[0.2em]"
              />
            </div>
            {error ? <p className="text-sm text-red-600 dark:text-red-400">{error}</p> : null}
            <Button
              type="submit"
              className="h-11 w-full"
              disabled={bootBusy || !bootName.trim() || !bootPin.trim()}
            >
              {bootBusy ? "Creating…" : "Create admin and continue"}
            </Button>
          </form>
        ) : (
          <form onSubmit={submit} className="mt-6 space-y-4">
            <div className="space-y-2">
              <Label htmlFor="pin">PIN</Label>
              <Input
                id="pin"
                type="password"
                inputMode="numeric"
                autoComplete="one-time-code"
                value={pin}
                onChange={(event) => setPin(event.target.value)}
                placeholder="Enter your PIN"
                className="h-11 text-base tracking-[0.2em]"
                autoFocus
              />
            </div>
            {error ? <p className="text-sm text-red-600 dark:text-red-400">{error}</p> : null}
            <Button type="submit" className="h-11 w-full" disabled={busy || !pin.trim()}>
              {busy ? "Signing in…" : "Continue"}
            </Button>
          </form>
        )}
      </div>
    </div>
  )
}
