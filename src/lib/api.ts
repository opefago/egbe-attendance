import { clearSession, readSession } from "@/lib/auth"

export class ApiError extends Error {
  status: number

  constructor(message: string, status: number) {
    super(message)
    this.status = status
  }
}

export async function apiFetch(path: string, init: RequestInit = {}) {
  const session = readSession()
  const headers = new Headers(init.headers)
  if (session?.token) headers.set("Authorization", `Bearer ${session.token}`)
  if (init.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json")
  }

  const response = await fetch(path, { ...init, headers, cache: "no-store" })
  const payload = await response.json().catch(() => ({}))

  if (response.status === 401) {
    clearSession()
  }

  if (!response.ok) {
    const message = typeof payload.error === "string" ? payload.error : "Request failed."
    throw new ApiError(message, response.status)
  }

  return payload
}
