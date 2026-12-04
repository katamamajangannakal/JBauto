import FullCalendar from "@fullcalendar/react"
import dayGrid from "@fullcalendar/daygrid"

export default function Calendar({ data }) {
  return (
    <div className="surface calendar">
      <FullCalendar
        plugins={[dayGrid]}
        locale="en"
        firstDay={1}
        initialDate={data[0].date}
        initialView="dayGridMonth"
        height="auto"
        headerToolbar={{ left: "title", center: "", right: "today prev,next" }}
        events={data.map((row) => ({
          id: row.id,
          start: row.date,
          title: row.title + " · " + row.model,
        }))}
      />
    </div>
  )
}
