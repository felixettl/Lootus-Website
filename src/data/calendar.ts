import { createCache } from '../lib/cache'
import { sanity } from '../lib/sanity'

const TIME_ZONE = 'Europe/Berlin'
const MAX_EVENTS = 10

export interface CalendarEvent {
  id: string
  title: string
  date: string
  dateLabel: string
  venue: string
  place: string
  time: string
  price: string
  lineup: string[]
  genre: string
  text: string
  detailedDescription: string
  tickets: string
  image: string
  status: 'upcoming' | 'past'
}

// Calendar-local YYYY-MM-DD for a date, independent of the server's own timezone.
function berlinDate(date: Date) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(date)
}

function formatTime(startsAt: string, endsAt?: string) {
  const fmt = (iso: string) =>
    new Date(iso).toLocaleTimeString('de-DE', { timeZone: TIME_ZONE, hour: '2-digit', minute: '2-digit' })
  return endsAt ? `${fmt(startsAt)} – ${fmt(endsAt)}` : fmt(startsAt)
}

const EVENT_FIELDS = `{
  "id": _id,
  title,
  startsAt,
  endsAt,
  allDay,
  venue,
  place,
  genre,
  price,
  lineup,
  text,
  detailedDescription,
  tickets,
  "image": image.asset._ref
}`

const UPCOMING_EVENTS = `*[_type == "event" && dateTime(coalesce(endsAt, startsAt)) >= dateTime($from)]
  | order(startsAt asc)`
const QUERY = `${UPCOMING_EVENTS}[0...$limit] ${EVENT_FIELDS}`
const ALL_EVENTS_QUERY = `${UPCOMING_EVENTS} ${EVENT_FIELDS}`

function toEvent(row: any): CalendarEvent {
  const date = berlinDate(new Date(row.startsAt))
  const [y, m, d] = date.split('-')
  return {
    id: row.id,
    title: row.title ?? '',
    date,
    dateLabel: `${d}.${m}.${y}`,
    venue: row.venue ?? '',
    place: row.place ?? '',
    time: row.allDay ? '' : formatTime(row.startsAt, row.endsAt),
    price: row.price ?? '',
    lineup: row.lineup ?? [],
    genre: row.genre ?? '',
    text: row.text ?? '',
    detailedDescription: row.detailedDescription ?? '',
    tickets: row.tickets ?? '',
    image: row.image ?? '',
    status: new Date(row.endsAt || row.startsAt) > new Date() ? 'upcoming' : 'past',
  }
}

async function loadEvents(
  previous: CalendarEvent[] | undefined,
  query: string,
  limit?: number,
  label = 'events',
): Promise<CalendarEvent[]> {
  try {
    // Over-fetch from 36h ago so events running into today are included, then trim by Berlin date.
    const rows = await sanity.fetch<any[]>(query, {
      from: new Date(Date.now() - 36 * 3600 * 1000).toISOString(),
      ...(limit === undefined ? {} : { limit: limit + 10 }),
    })
    const today = berlinDate(new Date())
    const events = rows.map(toEvent).filter((event) => event.date >= today)
    return limit === undefined ? events : events.slice(0, limit)
  } catch (err) {
    console.error(`[sanity] ${label} fetch failed:`, err)
    return previous ?? []
  }
}

export const fetchEvents = createCache<CalendarEvent[]>((previous) =>
  loadEvents(previous, QUERY, MAX_EVENTS),
)

export const fetchAllEvents = createCache<CalendarEvent[]>((previous) =>
  loadEvents(previous, ALL_EVENTS_QUERY, undefined, 'full events'),
)
