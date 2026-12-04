import assert from "node:assert/strict"
import { spawn } from "node:child_process"
import { once } from "node:events"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { createInterface } from "node:readline"
import test from "node:test"
import { fileURLToPath } from "node:url"

test(
  "dealer sign-in, superadmin recovery and session revocation",
  { timeout: 60000 },
  async (t) => {
    const password = "password for unit test only"
    const adminPassword = "admin credential for unit test only"
    const dir = await mkdtemp(join(tmpdir(), "dealer-api-test-"))
    const binary = fileURLToPath(
      new URL(
        "../../target/debug/dealer-api" + (process.platform === "win32" ? ".exe" : ""),
        import.meta.url,
      ),
    )
    const child = spawn(binary, [], {
      cwd: dir,
      windowsHide: true,
      env: {
        ...process.env,
        DEALER_BIND: "127.0.0.1:0",
        DEALER_DB: join(dir, "test.sqlite"),
        DEALER_USERNAME: "dealer",
        DEALER_PASSWORD: password,
        SUPERADMIN_USERNAME: "superadmin",
        SUPERADMIN_PASSWORD: adminPassword,
      },
      stdio: ["ignore", "pipe", "inherit"],
    })
    t.after(async () => {
      if (child.exitCode === null && child.signalCode === null && child.pid) {
        const stopped = once(child, "exit")
        child.kill()
        await stopped
      }
      await rm(dir, { recursive: true, force: true })
    })
    await once(child, "spawn")
    const lines = createInterface({ input: child.stdout })
    const ready = await lines[Symbol.asyncIterator]().next()
    assert.match(ready.value ?? "", /^Listening on http:/)
    const url = ready.value.slice("Listening on ".length) + "/api"
    const login = (username, password) =>
      fetch(url + "/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      })
    assert.equal((await fetch(url + "/agenda")).status, 401)
    assert.equal((await login("dealer", "wrong password")).status, 401)
    assert.equal((await login("unknown", password)).status, 401)
    const response = await login("dealer", password)
    assert.deepEqual(await response.json(), { username: "dealer", role: "dealer" })
    const cookie = response.headers.get("set-cookie")
    assert.match(cookie, /HttpOnly/)
    const headers = { Cookie: cookie.split(";")[0] }
    assert.deepEqual(await (await fetch(url + "/session", { headers })).json(), {
      username: "dealer",
      role: "dealer",
    })
    assert.equal((await fetch(url + "/agenda", { headers })).status, 200)
    const queue = url + "/password-requests"
    const request = (username) =>
      fetch(queue, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username }),
      })
    assert.equal((await request(" ")).status, 400)
    assert.equal((await request("unknown")).status, 202)
    assert.equal((await request(" dealer ")).status, 202)
    assert.equal((await request("dealer")).status, 202)
    assert.equal((await fetch(queue)).status, 401)
    assert.equal((await fetch(queue, { headers })).status, 403)
    const admin = await login("superadmin", adminPassword)
    const adminHeaders = {
      Cookie: admin.headers.get("set-cookie").split(";")[0],
      "Content-Type": "application/json",
    }
    const pending = await (await fetch(queue, { headers: adminHeaders })).json()
    assert.equal(pending.length, 1)
    assert.equal(pending[0].username, "dealer")
    const resolve = (headers, body) =>
      fetch(queue, { method: "PATCH", headers, body: JSON.stringify(body) })
    const action = { id: pending[0].id, action: "reset", password: "replacement for this test" }
    assert.equal(
      (await resolve({ ...headers, "Content-Type": "application/json" }, action)).status,
      403,
    )
    assert.equal((await resolve(adminHeaders, { ...action, password: "" })).status, 400)
    assert.equal((await resolve(adminHeaders, action)).status, 200)
    assert.equal((await resolve(adminHeaders, action)).status, 409)
    assert.deepEqual(await (await fetch(queue, { headers: adminHeaders })).json(), [])
    assert.equal((await fetch(url + "/agenda", { headers })).status, 401)
    assert.equal((await login("dealer", password)).status, 401)
    assert.equal((await login("dealer", action.password)).status, 200)
    assert.equal((await fetch(url + "/session", { method: "DELETE", headers })).status, 200)
    assert.equal((await fetch(url + "/agenda", { headers })).status, 401)
  },
)
