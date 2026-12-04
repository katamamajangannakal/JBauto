import { useRef, useState } from "react"
import { Eye, EyeOff } from "lucide-react"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import Brand from "../components/Brand"
import { Input } from "../components/ui/input"
import { Button } from "../components/ui/button"
import { loginSchema, savedUsername } from "./session"

const rememberedKey = "vinfast.remembered.username"

export default function Login({ onLogin }) {
  const [remembered] = useState(() => savedUsername("localStorage", rememberedKey))
  const [remember, setRemember] = useState(() => {
    try {
      return localStorage.getItem(rememberedKey) !== ""
    } catch {
      return false
    }
  })
  const [showPassword, setShowPassword] = useState(false)
  const [step, setStep] = useState("login")
  const recovering = step === "request"
  const heading = useRef(null)
  const {
    register,
    handleSubmit,
    setError,
    clearErrors,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(recovering ? loginSchema.pick({ username: true }) : loginSchema),
    defaultValues: { username: remembered, password: "" },
  })
  function navigate(next) {
    clearErrors()
    setValue("password", "")
    setShowPassword(false)
    setStep(next)
    requestAnimationFrame(() => heading.current?.focus())
  }
  return (
    <main className="login-layout">
      <div className="login-stack">
        <div className="form-panel">
          <Brand />
          <h1 ref={heading} tabIndex={-1}>
            {step === "sent"
              ? "Request received"
              : recovering
                ? "Forgot password?"
                : "Dealer portal"}
          </h1>
          {step === "sent" ? (
            <>
              <p className="intro" role="status">
                If the username matches a dealer account, the superadmin will receive your request.
              </p>
              <Button className="enter" onClick={() => navigate("login")}>
                Back to sign in
              </Button>
            </>
          ) : (
            <form
              noValidate
              onSubmit={handleSubmit(async (credentials) => {
                if (recovering) {
                  try {
                    const response = await fetch("/api/password-requests", {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ username: credentials.username }),
                    })
                    if (response.status === 429)
                      throw new Error("Too many requests. Try again in five minutes.")
                    if (response.status !== 202)
                      throw new Error("Could not send your request. Please try again.")
                    navigate("sent")
                  } catch (error) {
                    setError("root", {
                      message:
                        error instanceof TypeError
                          ? "Cannot reach the server. Please try again."
                          : error.message,
                    })
                  }
                  return
                }
                try {
                  await onLogin(credentials)
                } catch (error) {
                  setError("root", { message: error.message })
                  return
                }
                try {
                  localStorage.setItem(rememberedKey, remember ? credentials.username : "")
                } catch {
                  /* Remembering a username is optional. */
                }
              })}
            >
              <p className="intro">
                {recovering
                  ? "Enter your dealer username to request a password reset from the superadmin."
                  : "Sign in to your dealer account."}
              </p>
              <label className="field-label" htmlFor="username">
                Username
              </label>
              <div className="field">
                <Input
                  {...register("username")}
                  id="username"
                  autoComplete="username"
                  autoCapitalize="none"
                  spellCheck={false}
                  aria-invalid={Boolean(errors.username)}
                  aria-describedby={errors.username ? "username-error" : undefined}
                  placeholder="Your username"
                />
              </div>
              {errors.username && (
                <p role="alert" id="username-error" className="error">
                  {errors.username.message}
                </p>
              )}
              {!recovering && (
                <>
                  <label className="field-label password-label" htmlFor="password">
                    Password
                  </label>
                  <div className="field password-field">
                    <Input
                      {...register("password")}
                      type={showPassword ? "text" : "password"}
                      id="password"
                      autoComplete="current-password"
                      placeholder="Your password"
                      aria-invalid={Boolean(errors.password)}
                      aria-describedby={errors.password ? "password-error" : undefined}
                    />
                    <button
                      type="button"
                      className="reveal"
                      aria-label={showPassword ? "Hide password" : "Show password"}
                      onClick={() => setShowPassword(!showPassword)}
                    >
                      {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                    </button>
                  </div>
                  {errors.password && (
                    <p role="alert" id="password-error" className="error">
                      {errors.password.message}
                    </p>
                  )}
                  <label className="remember">
                    <input
                      type="checkbox"
                      checked={remember}
                      onChange={(event) => setRemember(event.target.checked)}
                    />{" "}
                    Remember my username
                  </label>
                </>
              )}
              {errors.root && (
                <p role="alert" className="error login-error">
                  {errors.root.message}
                </p>
              )}
              <Button
                className={recovering ? "enter recovery-submit" : "enter"}
                type="submit"
                disabled={isSubmitting}
              >
                {recovering ? (isSubmitting ? "Sending…" : "Send reset request") : "Sign in"}
              </Button>
              {recovering && (
                <button
                  className="text-action back-action"
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => navigate("login")}
                >
                  Back to sign in
                </button>
              )}
            </form>
          )}
        </div>
        {step === "login" && (
          <button
            className="text-action forgot-link"
            type="button"
            onClick={() => navigate("request")}
            disabled={isSubmitting}
          >
            Forgot password?
          </button>
        )}
      </div>
    </main>
  )
}
