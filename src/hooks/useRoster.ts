import { useCallback, useEffect, useState } from "react"
import { ApiError, apiFetch } from "@/lib/api"
import { normalizeRoster } from "@/lib/guests"
import type { Guest, SheetSource } from "@/lib/types"

export function useRoster(enabled: boolean, pollMs = 0, onUnauthorized?: () => void) {
  const [guests, setGuests] = useState<Guest[]>([])
  const [source, setSource] = useState<SheetSource>("none")
  const [status, setStatus] = useState("Loading the sheet…")

  const load = useCallback(async () => {
    try {
      const payload = await apiFetch("/api/roster")
      setGuests(normalizeRoster(payload))
      setSource("api")
      setStatus("Google Sheet connected")
    } catch (error) {
      const apiMessage = error instanceof Error ? error.message : "Could not load Google Sheets."
      if (error instanceof ApiError && error.status === 401) {
        setGuests([])
        setSource("none")
        setStatus(apiMessage)
        onUnauthorized?.()
        throw error
      }
      setGuests([])
      setSource("none")
      setStatus(apiMessage)
    }
  }, [onUnauthorized])

  useEffect(() => {
    if (!enabled) return
    let active = true
    void load().catch(() => {
      if (!active) return
    })
    return () => {
      active = false
    }
  }, [enabled, load])

  useEffect(() => {
    if (!enabled || !pollMs) return
    const id = window.setInterval(() => {
      void load().catch(() => undefined)
    }, pollMs)
    return () => window.clearInterval(id)
  }, [enabled, pollMs, load])

  return { guests, setGuests, source, status, setStatus, reload: load }
}
