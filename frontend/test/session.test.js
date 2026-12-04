import assert from "node:assert/strict"
import test from "node:test"
import { loginSchema, savedUsername } from "../src/auth/session.js"

test("reject invalid credentials and trim only the username", () => {
  const password = " test credential "
  assert.equal(loginSchema.safeParse({ username: "  ", password }).success, false)
  assert.equal(loginSchema.safeParse({ username: "a".repeat(65), password }).success, false)
  assert.equal(loginSchema.safeParse({ username: "dealer", password: "" }).success, false)
  assert.deepEqual(loginSchema.parse({ username: "  dealer  ", password }), {
    username: "dealer",
    password,
  })
})

test("ignore invalid or inaccessible remembered usernames", () => {
  globalThis.window = { sessionStorage: { getItem: () => " " } }
  try {
    assert.equal(savedUsername("sessionStorage", "name"), "")
    assert.equal(savedUsername("localStorage", "name"), "")
  } finally {
    delete globalThis.window
  }
})
