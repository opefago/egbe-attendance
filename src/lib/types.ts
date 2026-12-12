export type Guest = {
  row: number
  firstName: string
  lastName: string
  email: string
  tableName: string
  tableNumber: number
  checked: boolean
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
