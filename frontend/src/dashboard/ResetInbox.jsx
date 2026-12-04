import { useEffect, useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { toast } from "sonner"
import { Input } from "../components/ui/input"
import { Button } from "../components/ui/button"
import { replacementPassword } from "../auth/session"

const endpoint = "/api/password-requests"
const dateFormat = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short" })

function Review({ request, onUpdate, onExpired }) {
  const [password, setPassword] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  async function complete(action) {
    if (action === "reset") {
      const parsed = replacementPassword.safeParse(password)
      if (!parsed.success) {
        setError(parsed.error.issues[0].message)
        return
      }
    }
    setError("")
    setBusy(true)
    try {
      const response = await fetch(endpoint, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: request.id,
          action,
          password: action === "reset" ? password : undefined,
        }),
      })
      if (response.status === 401) {
        onExpired()
        return
      }
      if (response.status === 409) {
        toast.info("This request has already been handled.")
      } else {
        if (!response.ok) throw new Error()
        toast.success(action === "reset" ? "Password updated." : "Request dismissed.")
      }
      setPassword("")
      await onUpdate()
    } catch {
      setError("Could not update the request. Please try again.")
    } finally {
      setBusy(false)
    }
  }
  return (
    <form
      className="surface review"
      onSubmit={(event) => {
        event.preventDefault()
        complete("reset")
      }}
    >
      <h2>{request.username}</h2>
      <p>
        Requested{" "}
        <time dateTime={request.requestedAt}>
          {dateFormat.format(new Date(request.requestedAt))}
        </time>
      </p>
      <p>Verify the requester’s identity, then share the new password with them privately.</p>
      <label className="field-label" htmlFor={request.id}>
        New password
      </label>
      <div className="field">
        <Input
          id={request.id}
          type="password"
          autoComplete="new-password"
          value={password}
          placeholder="At least 12 characters"
          onChange={(event) => setPassword(event.target.value)}
        />
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="review-actions">
        <Button type="submit" disabled={busy}>
          Set new password
        </Button>
        <button
          type="button"
          className="text-action"
          disabled={busy}
          onClick={() => complete("dismiss")}
        >
          Dismiss request
        </button>
      </div>
    </form>
  )
}

export default function ResetInbox({ onExpired }) {
  const inbox = useQuery({
    queryKey: ["password-requests"],
    refetchInterval: 15_000,
    queryFn: async () => {
      const response = await fetch(endpoint)
      if (!response.ok)
        throw Object.assign(new Error("Could not load requests."), { status: response.status })
      return response.json()
    },
  })
  useEffect(() => {
    if (inbox.error?.status === 401) onExpired()
  }, [inbox.error, onExpired])
  if (inbox.isPending) return <p role="status">Loading requests…</p>
  if (inbox.isError)
    return (
      <p role="alert">
        Could not load requests.{" "}
        <button className="text-action" onClick={() => inbox.refetch()}>
          Try again
        </button>
      </p>
    )
  if (!inbox.data.length)
    return (
      <div className="surface" role="status">
        No pending reset requests.
      </div>
    )
  return inbox.data.map((request) => (
    <Review key={request.id} request={request} onUpdate={inbox.refetch} onExpired={onExpired} />
  ))
}
