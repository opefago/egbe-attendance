import type { Guest, RosterPayload, TableGroup } from "@/lib/types"

const STORAGE_KEY = "egbe-attendance-checks"

export function normalizeGuest(guest: Guest): Guest {
  return {
    row: Number(guest.row),
    firstName: guest.firstName ?? "",
    lastName: guest.lastName ?? "",
    email: guest.email ?? "",
    tableName: guest.tableName || `Table ${guest.tableNumber}`,
    tableNumber: Number(guest.tableNumber),
    checked: guest.checked === true,
  }
}

export function normalizeRoster(payload: RosterPayload): Guest[] {
  return (payload.guests ?? [])
    .map(normalizeGuest)
    .sort((a, b) => a.row - b.row)
}

export function fullName(guest: Guest) {
  return `${guest.firstName} ${guest.lastName}`.trim()
}

export function initials(guest: Guest) {
  return `${guest.firstName.charAt(0)}${guest.lastName.charAt(0)}`.toUpperCase() || "?"
}

export function guestMatches(guest: Guest, query: string) {
  const needle = query.trim().toLowerCase()
  if (!needle) return false
  const haystack = `${guest.firstName} ${guest.lastName} ${guest.email} ${guest.tableName} ${guest.tableNumber}`.toLowerCase()
  return haystack.includes(needle)
}

export function groupByTable(guests: Guest[]): TableGroup[] {
  const groups = new Map<number, TableGroup>()
  for (const guest of guests) {
    const group = groups.get(guest.tableNumber)
    if (group) group.guests.push(guest)
    else {
      groups.set(guest.tableNumber, {
        tableNumber: guest.tableNumber,
        tableName: guest.tableName,
        guests: [guest],
      })
    }
  }
  return [...groups.values()].sort((a, b) => a.tableNumber - b.tableNumber)
}

export function seatPoint(index: number, count: number) {
  const angle = -Math.PI / 2 + (index / count) * Math.PI * 2
  const radius = 37
  return {
    x: 50 + Math.cos(angle) * radius,
    y: 50 + Math.sin(angle) * radius,
  }
}

export function readLocalChecks() {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}") as Record<string, boolean>
    return parsed
  } catch {
    return {}
  }
}

export function applyLocalChecks(guests: Guest[]) {
  const saved = readLocalChecks()
  return guests.map((guest) =>
    Object.prototype.hasOwnProperty.call(saved, String(guest.row))
      ? { ...guest, checked: !!saved[guest.row] }
      : guest,
  )
}

export function writeLocalChecks(guests: Guest[]) {
  const saved: Record<string, boolean> = {}
  for (const guest of guests) saved[guest.row] = guest.checked
  localStorage.setItem(STORAGE_KEY, JSON.stringify(saved))
}

export function toCsv(guests: Guest[]) {
  const rows = [["FIRST NAME", "LAST NAME", "EMAIL", "TABLE NAME", "TABLE NUMBER", "CHECKED"]]
  for (const guest of guests) {
    rows.push([
      guest.firstName,
      guest.lastName,
      guest.email,
      guest.tableName,
      String(guest.tableNumber),
      guest.checked ? "TRUE" : "FALSE",
    ])
  }
  return rows
    .map((row) =>
      row
        .map((value) => (/[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value))
        .join(","),
    )
    .join("\r\n")
}
