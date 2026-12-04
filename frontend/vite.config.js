import { defineConfig } from "vite"
import react from "@vitejs/plugin-react"
import tailwindcss from "@tailwindcss/vite"
import { fileURLToPath } from "node:url"

const directory = (path) => fileURLToPath(new URL(path, import.meta.url))
const proxy = { "/api": { target: "http://127.0.0.1:3001", changeOrigin: false } }

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { "@": directory("./src") } },
  server: {
    host: "127.0.0.1",
    port: 5173,
    strictPort: true,
    proxy,
    fs: { allow: [directory("."), directory("../node_modules")] },
  },
  preview: { proxy },
})
