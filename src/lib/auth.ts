export type Role = "admin" | "staff"

export type Session = {
  token: string
  role: Role
  name: string
  expiresAt: string
}

const STORAGE_KEY = "egbe-attendance-session"

export function readSession(): Session | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Session
    if (!parsed?.token || !parsed?.name || (parsed.role !== "admin" && parsed.role !== "staff")) {
      return null
    }
    if (parsed.expiresAt && Date.parse(parsed.expiresAt) <= Date.now()) {
      clearSession()
      return null
    }
    return parsed
  } catch {
    return null
  }
}

export function writeSession(session: Session) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(session))
}

export function clearSession() {
  localStorage.removeItem(STORAGE_KEY)
}
