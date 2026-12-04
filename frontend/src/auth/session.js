import { z } from "zod"

export const usernameSchema = z
  .string()
  .trim()
  .min(1, "Enter your username.")
  .max(64, "Use up to 64 characters.")
export const replacementPassword = z
  .string()
  .min(12, "Use at least 12 characters.")
  .max(256, "Use up to 256 characters.")
export const loginSchema = z.object({
  username: usernameSchema,
  password: z.string().min(1, "Enter your password.").max(256, "Use up to 256 characters."),
})

export function savedUsername(storageName, key) {
  try {
    const result = usernameSchema.safeParse(window[storageName].getItem(key))
    return result.success ? result.data : ""
  } catch {
    return ""
  }
}
