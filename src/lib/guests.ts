import type { AuditEvent, Guest, RosterPayload, TableGroup } from "@/lib/types"

const STORAGE_KEY = "egbe-attendance-checks"

export function parseAudit(raw: unknown): AuditEvent[] {
  if (Array.isArray(raw)) {
    return raw
      .map((item) => {
        if (!item || typeof item !== "object") return null
        const event = item as Partial<AuditEvent>
        const action = event.action === "undo" ? "undo" : event.action === "checkin" ? "checkin" : null
        const by = String(event.by ?? "").trim()
        if (!action || !by) return null
        return { at: String(event.at ?? "").trim(), action, by }
      })
      .filter((event): event is AuditEvent => event != null)
  }

  const text = String(raw ?? "").trim()
  if (!text) return []
  return text
    .split(/\r?\n/)
    .map((line) => {
      const [at = "", actionRaw = "", ...byParts] = line.split("|")
      const action =
        actionRaw.trim().toLowerCase() === "undo"
          ? "undo"
          : actionRaw.trim().toLowerCase() === "checkin"
            ? "checkin"
            : null
      const by = byParts.join("|").trim()
      if (!action || !by) return null
      return { at: at.trim(), action, by }
    })
    .filter((event): event is AuditEvent => event != null)
}

export function serializeAudit(events: AuditEvent[]) {
  return events.map((event) => `${event.at}|${event.action}|${event.by}`).join("\n")
}

export function appendAuditEvent(
  events: AuditEvent[],
  action: AuditEvent["action"],
  by: string,
  at = new Date().toISOString(),
): AuditEvent[] {
  return [...events, { at, action, by: by.trim() }]
}

export function normalizeGuest(guest: Guest): Guest {
  return {
    row: Number(guest.row),
    firstName: guest.firstName ?? "",
    lastName: guest.lastName ?? "",
    email: guest.email ?? "",
    tableName: guest.tableName || `Table ${guest.tableNumber}`,
    tableNumber: Number(guest.tableNumber),
    seatNumber: Number(guest.seatNumber) || 0,
    checked: guest.checked === true,
    checkedBy: guest.checkedBy ?? "",
    audit: parseAudit(guest.audit),
  }
}

export function assignSeatNumbers(guests: Guest[]): Guest[] {
  const byTable = new Map<number, Guest[]>()
  for (const guest of guests) {
    const list = byTable.get(guest.tableNumber)
    if (list) list.push(guest)
    else byTable.set(guest.tableNumber, [guest])
  }
  const seatByRow = new Map<number, number>()
  for (const list of byTable.values()) {
    list
      .sort((a, b) => a.row - b.row)
      .forEach((guest, index) => {
        seatByRow.set(guest.row, index + 1)
      })
  }
  return guests.map((guest) => ({
    ...guest,
    seatNumber: seatByRow.get(guest.row) ?? 1,
  }))
}

export function normalizeRoster(payload: RosterPayload): Guest[] {
  return assignSeatNumbers(
    (payload.guests ?? [])
      .map(normalizeGuest)
      .sort((a, b) => a.row - b.row),
  )
}

export function fullName(guest: Guest) {
  return `${guest.firstName} ${guest.lastName}`.trim()
}

export function seatLabel(guest: Guest) {
  return `Seat ${guest.seatNumber}`
}

export function guestLabel(guest: Guest) {
  const name = fullName(guest)
  return name ? `${seatLabel(guest)} · ${name}` : seatLabel(guest)
}

export function initials(guest: Guest) {
  return `${guest.firstName.charAt(0)}${guest.lastName.charAt(0)}`.toUpperCase() || "?"
}

export function guestMatches(guest: Guest, query: string) {
  const needle = query.trim().toLowerCase()
  if (!needle) return false
  const haystack =
    `${guest.firstName} ${guest.lastName} ${guest.email} ${guest.tableName} ${guest.tableNumber} seat ${guest.seatNumber} ${guest.checkedBy}`.toLowerCase()
  return haystack.includes(needle)
}

export function tableIsFull(guestsAtTable: Guest[]) {
  return guestsAtTable.length > 0 && guestsAtTable.every((guest) => guest.checked)
}

export function filterGuests(
  guests: Guest[],
  options: {
    query?: string
    filter?: "all" | "waiting" | "in"
    tableNumber?: number | null
    tableStatus?: "all" | "full" | "available"
  },
) {
  const query = options.query?.trim() ?? ""
  const filter = options.filter ?? "all"
  const tableNumber = options.tableNumber ?? null
  const tableStatus = options.tableStatus ?? "all"
  const byTable = groupByTable(guests)
  const fullTables = new Set(
    byTable.filter((table) => tableIsFull(table.guests)).map((table) => table.tableNumber),
  )

  return guests.filter((guest) => {
    if (tableNumber != null && guest.tableNumber !== tableNumber) return false
    if (tableStatus === "full" && !fullTables.has(guest.tableNumber)) return false
    if (tableStatus === "available" && fullTables.has(guest.tableNumber)) return false
    if (filter === "waiting" && guest.checked) return false
    if (filter === "in" && !guest.checked) return false
    if (query && !guestMatches(guest, query)) return false
    return true
  })
}

/** On mobile, only keep tables relevant to search / selection so the plan stays scannable. */
export function filterPlanTables(
  tables: TableGroup[],
  options: {
    compact: boolean
    tableNumber?: number | "all"
    queryActive?: boolean
    matchedTableNumbers?: Set<number>
    focusTableNumber?: number | null
  },
): TableGroup[] {
  const tableNumber = options.tableNumber ?? "all"
  let list =
    tableNumber === "all" ? tables : tables.filter((table) => table.tableNumber === tableNumber)

  if (!options.compact || tableNumber !== "all") return list

  if (options.queryActive) {
    const matched = options.matchedTableNumbers ?? new Set<number>()
    return list.filter((table) => matched.has(table.tableNumber))
  }

  const focus = options.focusTableNumber
  if (focus != null) {
    return list.filter((table) => table.tableNumber === focus)
  }

  return list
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
  return [...groups.values()]
    .map((group) => ({
      ...group,
      guests: [...group.guests].sort((a, b) => a.seatNumber - b.seatNumber || a.row - b.row),
    }))
    .sort((a, b) => a.tableNumber - b.tableNumber)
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
  const rows = [
    [
      "FIRST NAME",
      "LAST NAME",
      "EMAIL",
      "TABLE NAME",
      "TABLE NUMBER",
      "SEAT",
      "CHECKED",
      "CHECKED BY",
      "AUDIT",
    ],
  ]
  for (const guest of guests) {
    rows.push([
      guest.firstName,
      guest.lastName,
      guest.email,
      guest.tableName,
      String(guest.tableNumber),
      String(guest.seatNumber),
      guest.checked ? "TRUE" : "FALSE",
      guest.checkedBy || "",
      serializeAudit(guest.audit),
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
