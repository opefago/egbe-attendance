import { useState } from "react"
import { AdminMonitor } from "@/components/AdminMonitor"
import { GuestDirectory } from "@/components/GuestDirectory"
import { LoginPage } from "@/components/LoginPage"
import { StaffCheckin } from "@/components/StaffCheckin"
import { StaffManage } from "@/components/StaffManage"
import { TablesOverview } from "@/components/TablesOverview"
import { clearSession, readSession, type Session } from "@/lib/auth"

type AdminView = "monitor" | "staff" | "guests" | "tables"

export default function App() {
  const [session, setSession] = useState<Session | null>(() => readSession())
  const [adminView, setAdminView] = useState<AdminView>("monitor")

  function signOut() {
    clearSession()
    setSession(null)
    setAdminView("monitor")
  }

  if (!session) {
    return <LoginPage onSignedIn={setSession} />
  }

  if (session.role === "admin") {
    if (adminView === "staff") {
      return (
        <StaffManage
          session={session}
          onBack={() => setAdminView("monitor")}
          onUnauthorized={signOut}
        />
      )
    }
    if (adminView === "guests") {
      return (
        <GuestDirectory
          session={session}
          onBack={() => setAdminView("monitor")}
          onUnauthorized={signOut}
        />
      )
    }
    if (adminView === "tables") {
      return (
        <TablesOverview
          session={session}
          onBack={() => setAdminView("monitor")}
          onUnauthorized={signOut}
        />
      )
    }
    return (
      <AdminMonitor
        session={session}
        onSignOut={signOut}
        onUnauthorized={signOut}
        onManageStaff={() => setAdminView("staff")}
        onOpenGuests={() => setAdminView("guests")}
        onOpenTables={() => setAdminView("tables")}
      />
    )
  }

  return <StaffCheckin session={session} onSignOut={signOut} onUnauthorized={signOut} />
}
