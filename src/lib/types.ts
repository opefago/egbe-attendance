export type AuditAction = "checkin" | "undo"

export type AuditEvent = {
  at: string
  action: AuditAction
  by: string
}

export type Guest = {
  row: number
  firstName: string
  lastName: string
  email: string
  tableName: string
  tableNumber: number
  /** 1-based seat index within the table (sheet row order). */
  seatNumber: number
  checked: boolean
  checkedBy: string
  /** Chronological check-in / undo history (oldest first). */
  audit: AuditEvent[]
}

export type RosterPayload = {
  guests?: Guest[]
}

export type Filter = "all" | "waiting" | "in"

export type SheetSource = "api" | "local" | "none"

export type TableGroup = {
  tableNumber: number
  tableName: string
  guests: Guest[]
}

export type StaffMember = {
  row: number
  name: string
  privilege: "admin" | "staff"
}
