import { lazy, Suspense, useEffect, useRef, useState } from "react"
import { MotionConfig, motion } from "motion/react"
import { CircleHelp, Globe2, X } from "lucide-react"
import { Toaster, toast } from "sonner"
import Brand from "./components/Brand"
import Login from "./auth/Login"

const loadDashboard = () => import("./dashboard/Dashboard")
const Dashboard = lazy(loadDashboard)

function Help() {
  const dialog = useRef(null)
  return (
    <>
      <button className="help" onClick={() => dialog.current.showModal()}>
        <CircleHelp size={16} /> Help
      </button>
      <dialog ref={dialog} aria-labelledby="help-title">
        <div className="dialog-title">
          <h2 id="help-title">Sign-in help</h2>
          <button aria-label="Close help" onClick={() => dialog.current.close()}>
            <X size={20} />
          </button>
        </div>
        <p>Enter your dealer username and password, then select “Sign in”.</p>
        <p>
          Choose “Forgot password?” and enter your username to send a recovery request to the
          superadmin.
        </p>
      </dialog>
    </>
  )
}
function Loading() {
  return (
    <main className="loading" role="status" aria-live="polite">
      <img src="/mark.png" alt="" />
      <h1>Opening workspace</h1>
      <div className="progress-track">
        <motion.i
          initial={{ scaleX: 0.08 }}
          animate={{ scaleX: 1 }}
          transition={{ duration: 0.65 }}
        />
      </div>
    </main>
  )
}

export default function App() {
  const [identity, setIdentity] = useState(null)
  const username = identity?.username
  const [loading, setLoading] = useState(true)
  useEffect(() => {
    fetch("/api/session")
      .then((response) => {
        if (!response.ok) throw new Error()
        return response.json()
      })
      .then((session) => setIdentity(session.username ? session : null))
      .catch(() => toast.error("We could not check your session. Please sign in again."))
      .finally(() => setLoading(false))
  }, [])
  useEffect(() => {
    document.title = (username ? "Dashboard" : "Sign in") + " · VinFast JB Sriwijaya"
  }, [username])
  async function login(credentials) {
    let response
    try {
      response = await fetch("/api/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(credentials),
      })
    } catch {
      throw new Error("Cannot reach the server. Please try again.")
    }
    if (response.status === 401) throw new Error("Incorrect username or password.")
    if (response.status === 429) throw new Error("Too many attempts. Try again in five minutes.")
    if (!response.ok) throw new Error("Could not sign in. Please try again.")
    const session = await response.json()
    setLoading(true)
    try {
      await Promise.all([loadDashboard(), new Promise((resolve) => setTimeout(resolve, 650))])
      setIdentity(session)
      toast.success("Signed in")
    } catch {
      toast.error("Could not load the dashboard. Refresh the page to try again.")
    } finally {
      setLoading(false)
    }
  }
  async function logout() {
    try {
      const response = await fetch("/api/session", { method: "DELETE" })
      if (!response.ok) throw new Error()
      setIdentity(null)
      toast.success("Signed out")
    } catch {
      toast.error("Could not sign out. Please try again.")
    }
  }
  return (
    <MotionConfig reducedMotion="user">
      <div className="app">
        {username && (
          <header className="topbar">
            <div className="top-brand">
              <Brand />
              <span className="brand-divider" />
              <span className="workspace-name">Dealer Workspace</span>
            </div>
            <Help />
          </header>
        )}
        {loading ? (
          <Loading />
        ) : username ? (
          <Suspense fallback={<Loading />}>
            <Dashboard {...identity} onLogout={logout} onExpired={() => setIdentity(null)} />
          </Suspense>
        ) : (
          <Login onLogin={login} />
        )}
        {username && (
          <footer>
            <span>© {new Date().getFullYear()} VinFast JB Sriwijaya</span>
            <span>
              <Globe2 size={14} /> English
            </span>
          </footer>
        )}
      </div>
      <Toaster theme="light" position="bottom-center" />
    </MotionConfig>
  )
}
