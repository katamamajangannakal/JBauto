import { lazy, Suspense, useEffect, useState } from "react"
import { Refine, useList } from "@refinedev/core"
import { QueryClient } from "@tanstack/react-query"
import {
  flexRender,
  getCoreRowModel,
  getSortedRowModel,
  useReactTable,
} from "@tanstack/react-table"
import { BarChart, Bar, XAxis, YAxis, ResponsiveContainer, Tooltip, CartesianGrid } from "recharts"
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  CalendarDays,
  KeyRound,
  LayoutDashboard,
  LogOut,
} from "lucide-react"
import { z } from "zod"
import { Button } from "../components/ui/button"
import ResetInbox from "./ResetInbox"

const Calendar = lazy(() => import("./Calendar"))
const agendaSchema = z.array(
  z.object({
    id: z.string(),
    date: z.iso.date(),
    title: z.string(),
    model: z.string(),
  }),
)
const provider = {
  getApiUrl: () => "/api",
  async getList() {
    const response = await fetch("/api/agenda")
    if (!response.ok)
      throw Object.assign(new Error("Could not load the schedule."), {
        statusCode: response.status,
      })
    const data = agendaSchema.parse(await response.json())
    return { data, total: data.length }
  },
}
const dateFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
})
const columns = [
  {
    accessorKey: "date",
    header: "Date",
    cell: ({ getValue }) => dateFormat.format(new Date(getValue())),
  },
  { accessorKey: "title", header: "Activity" },
  { accessorKey: "model", header: "Model" },
]

function AgendaTable({ data }) {
  const table = useReactTable({
    data,
    columns,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
  })
  return (
    <table>
      <thead>
        {table.getHeaderGroups().map((group) => (
          <tr key={group.id}>
            {group.headers.map((header) => {
              const sort = header.column.getIsSorted()
              const Icon = sort === "asc" ? ArrowUp : sort === "desc" ? ArrowDown : ArrowUpDown
              return (
                <th
                  key={header.id}
                  scope="col"
                  aria-sort={sort === "asc" ? "ascending" : sort === "desc" ? "descending" : "none"}
                >
                  <button onClick={header.column.getToggleSortingHandler()}>
                    {header.column.columnDef.header}
                    <Icon size={12} />
                  </button>
                </th>
              )
            })}
          </tr>
        ))}
      </thead>
      <tbody>
        {table.getRowModel().rows.map((row) => (
          <tr key={row.id}>
            {row.getVisibleCells().map((cell) => (
              <td key={cell.id}>{flexRender(cell.column.columnDef.cell, cell.getContext())}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function Overview({ data }) {
  const models = Array.from(new Set(data.map((row) => row.model))).sort()
  const counts = models.map((model) => ({
    model,
    count: data.filter((row) => row.model === model).length,
  }))
  return (
    <div className="overview">
      <section className="surface">
        <h2>Activities by model</h2>
        <div className="chart">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={counts} margin={{ top: 14, left: -32, right: 8 }}>
              <CartesianGrid vertical={false} stroke="var(--line)" strokeDasharray="3 5" />
              <XAxis dataKey="model" tickLine={false} stroke="var(--muted)" />
              <YAxis
                allowDecimals={false}
                axisLine={false}
                tickLine={false}
                stroke="var(--muted)"
              />
              <Tooltip
                cursor={{ fill: "var(--sage)" }}
                contentStyle={{ borderColor: "var(--line)" }}
              />
              <Bar
                dataKey="count"
                name="Activity"
                fill="var(--accent)"
                radius={[4, 4, 0, 0]}
                maxBarSize={56}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>
      <section className="surface">
        <h2>Scheduled activities</h2>
        <AgendaTable data={data} />
      </section>
    </div>
  )
}

function Workspace({ username, role, onLogout, onExpired }) {
  const isAdmin = role === "superadmin"
  const [page, setPage] = useState(isAdmin ? "requests" : "overview")
  const { result, query } = useList({ resource: "agenda", pagination: { mode: "off" } })
  const data = result.data
  useEffect(() => {
    if (query.error?.statusCode === 401) onExpired()
  }, [query.error, onExpired])
  return (
    <main className="workspace">
      <aside>
        <div className="nav-group">
          <button
            aria-current={page === "overview" ? "page" : undefined}
            onClick={() => setPage("overview")}
          >
            <LayoutDashboard size={17} /> Overview
          </button>
          <button
            aria-current={page === "calendar" ? "page" : undefined}
            onClick={() => setPage("calendar")}
          >
            <CalendarDays size={17} /> Calendar
          </button>
          {isAdmin && (
            <button
              aria-current={page === "requests" ? "page" : undefined}
              onClick={() => setPage("requests")}
            >
              <KeyRound size={17} /> Reset requests
            </button>
          )}
        </div>
        <button onClick={onLogout}>
          <LogOut size={17} /> Sign out
        </button>
      </aside>
      <div className="workspace-content">
        <div className="workspace-title">
          <div>
            <p>Signed in as {username}</p>
            <h1>
              {
                {
                  overview: "Dealer overview",
                  calendar: "Dealer calendar",
                  requests: "Reset requests",
                }[page]
              }
            </h1>
          </div>
          {page !== "requests" && <span className="demo">Sample data</span>}
        </div>
        {page === "requests" ? (
          <ResetInbox onExpired={onExpired} />
        ) : query.isPending ? (
          <p role="status">Loading schedule…</p>
        ) : query.isError ? (
          <div role="alert">
            Could not load the schedule. <Button onClick={() => query.refetch()}>Try again</Button>
          </div>
        ) : !data.length ? (
          <p>No activities scheduled.</p>
        ) : page === "overview" ? (
          <Overview data={data} />
        ) : (
          <Suspense fallback={<p role="status">Loading calendar…</p>}>
            <Calendar data={data} />
          </Suspense>
        )}
      </div>
    </main>
  )
}

export default function Dashboard(props) {
  const [queryClient] = useState(
    () => new QueryClient({ defaultOptions: { queries: { staleTime: 60_000, retry: 1 } } }),
  )
  return (
    <Refine
      dataProvider={provider}
      resources={[{ name: "agenda" }]}
      options={{ disableTelemetry: true, reactQuery: { clientConfig: queryClient } }}
    >
      <Workspace {...props} />
    </Refine>
  )
}
