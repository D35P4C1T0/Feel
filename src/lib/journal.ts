import { constellationEmotions, emotionValue, neutralEmotion, wheelEmotions } from './emotions.ts'
import type { Emotion } from './emotions.ts'
import type { Language } from './i18n.ts'

export type Grade = Emotion & { value: number }
export type Entry = {
  id: string
  day: string
  time: string
  grades: Grade[]
  note: string
  point?: { x: number; y: number }
}
export type DaySummary = {
  count: number
  strongest: Grade | null
  topColors: [string, string][]
}
export const sections = { calendar: 'Calendar', entries: 'Day entries' } as const
export type Section = keyof typeof sections
export type Settings = {
  name: string
  color: string
  darkMode?: boolean
  language?: Language
  weekStartsOn: 0 | 1 | 2 | 3 | 4 | 5 | 6
  layout: { id: Section; visible: boolean }[]
  reminder: { enabled: boolean; time: string; message: string; lastDay?: string }
}
export type Journal = { entries: Entry[]; emotions: Emotion[]; settings: Settings }

export const defaultJournal: Journal = {
  entries: [],
  emotions: [],
  settings: {
    name: '',
    color: '#b6584f',
    darkMode: false,
    language: 'it',
    weekStartsOn: 1,
    layout: [{ id: 'calendar', visible: true }, { id: 'entries', visible: true }],
    reminder: { enabled: false, time: '20:00', message: '' },
  },
}

export const noteLimit = 2000

const timeFmtCache = new Map<string, Intl.DateTimeFormat>()
const timeResultCache = new Map<string, string>()
const trendFmtCache = new Map<string, Intl.DateTimeFormat>()
const dateFmtCache = new Map<string, Intl.DateTimeFormat>()

export function cachedDateFormatter(locale: string | undefined, key: string, options: Intl.DateTimeFormatOptions) {
  const cacheKey = `${locale ?? ''}|${key}`
  let fmt = dateFmtCache.get(cacheKey)
  if (!fmt) {
    fmt = new Intl.DateTimeFormat(locale, options)
    dateFmtCache.set(cacheKey, fmt)
  }
  return fmt
}

export function createId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const bytes = new Uint8Array(16)
    crypto.getRandomValues(bytes)
    bytes[6] = (bytes[6] & 0x0f) | 0x40
    bytes[8] = (bytes[8] & 0x3f) | 0x80
    let hex = ''
    for (let i = 0; i < 16; i += 1) {
      const byte = bytes[i]
      hex += (byte < 16 ? '0' : '') + byte.toString(16)
    }
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 11)}`
}

export function dateKey(date: Date) {
  const y = date.getFullYear()
  const m = date.getMonth() + 1
  const d = date.getDate()
  const ys = y >= 1000 ? `${y}` : String(y).padStart(4, '0')
  return `${ys}-${m < 10 ? '0' : ''}${m}-${d < 10 ? '0' : ''}${d}`
}

export function parseDay(day: string) {
  if (day.length === 10 && day.charCodeAt(4) === 45 && day.charCodeAt(7) === 45) {
    const y = (day.charCodeAt(0) - 48) * 1000 + (day.charCodeAt(1) - 48) * 100 + (day.charCodeAt(2) - 48) * 10 + (day.charCodeAt(3) - 48)
    const m = (day.charCodeAt(5) - 48) * 10 + (day.charCodeAt(6) - 48)
    const d = (day.charCodeAt(8) - 48) * 10 + (day.charCodeAt(9) - 48)
    return new Date(y, m - 1, d)
  }
  const [year, month, date] = day.split('-').map(Number)
  return new Date(year, month - 1, date)
}

export function shiftDays(date: Date, offset: number) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + offset)
}

export function shiftMonths(date: Date, offset: number) {
  return new Date(date.getFullYear(), date.getMonth() + offset, 1)
}

export function monthGridWeeks(month: Date, weekStartsOn: 0 | 1 | 2 | 3 | 4 | 5 | 6) {
  const year = month.getFullYear()
  const monthIndex = month.getMonth()
  const first = new Date(year, monthIndex, 1)
  const lead = (first.getDay() - weekStartsOn + 7) % 7
  const weeks: Date[][] = new Array(6)
  for (let week = 0; week < 6; week += 1) {
    const row: Date[] = new Array(7)
    const base = 1 - lead + week * 7
    for (let offset = 0; offset < 7; offset += 1) {
      row[offset] = new Date(year, monthIndex, base + offset)
    }
    weeks[week] = row
  }
  return weeks
}

export function swipeMonthDirection(dx: number, durationMs: number): -1 | 0 | 1 {
  const distance = Math.abs(dx)
  const velocity = distance / Math.max(1, durationMs)
  if (distance < 48 && (distance < 26 || velocity < 0.35)) return 0
  return dx < 0 ? 1 : -1
}

export function pickerYears(focusYear: number, todayYear: number, loggedDays: Iterable<string>) {
  let min = Math.min(todayYear - 50, focusYear - 10)
  let max = Math.max(todayYear + 10, focusYear + 10)
  for (const key of loggedDays) {
    if (key.length < 4) continue
    const year = (key.charCodeAt(0) - 48) * 1000 + (key.charCodeAt(1) - 48) * 100 + (key.charCodeAt(2) - 48) * 10 + (key.charCodeAt(3) - 48)
    if (year < 0 || year > 9999 || Number.isNaN(year)) continue
    if (year < min) min = year
    if (year > max) max = year
  }
  const count = max - min + 1
  const years: number[] = new Array(count)
  for (let i = 0; i < count; i += 1) years[i] = max - i
  return years
}

export function localTime(date: Date) {
  const h = date.getHours()
  const m = date.getMinutes()
  return `${h < 10 ? '0' : ''}${h}:${m < 10 ? '0' : ''}${m}`
}

export function displayTime(time: string, locale?: string) {
  const loc = locale ?? ''
  const cacheKey = `${loc}|${time}`
  const cached = timeResultCache.get(cacheKey)
  if (cached !== undefined) return cached
  let fmt = timeFmtCache.get(loc)
  if (!fmt) {
    fmt = new Intl.DateTimeFormat(locale, { hour: 'numeric', minute: '2-digit' })
    timeFmtCache.set(loc, fmt)
  }
  let hours: number
  let minutes: number
  if (time.length === 5 && time.charCodeAt(2) === 58) {
    hours = (time.charCodeAt(0) - 48) * 10 + (time.charCodeAt(1) - 48)
    minutes = (time.charCodeAt(3) - 48) * 10 + (time.charCodeAt(4) - 48)
  } else {
    const parts = time.split(':')
    hours = Number(parts[0])
    minutes = Number(parts[1])
  }
  const formatted = fmt.format(new Date(2000, 0, 1, hours, minutes))
  if (timeResultCache.size < 2048) timeResultCache.set(cacheKey, formatted)
  return formatted
}

export function grade(emotion: Emotion, value: number): Grade {
  return { ...emotionValue(emotion), value }
}

const WHEEL_COUNT = wheelEmotions.length
const WHEEL_SECTOR = 360 / WHEEL_COUNT
const RAD_TO_DEG = 180 / Math.PI
const HALF_PI = Math.PI / 2

export function wheelGrades({ x, y }: NonNullable<Entry['point']>): Grade[] {
  const distSq = x * x + y * y
  const radius = distSq >= 1 ? 1 : Math.sqrt(distSq)
  const intensity = Math.round(radius * 10)
  if (intensity < 1) return [grade(neutralEmotion, 0)]
  const deg = Math.atan2(y, x) * RAD_TO_DEG
  let rel = (deg + 30) % 360
  if (rel < 0) rel += 360
  const index = Math.floor(rel / WHEEL_SECTOR)
  const frac = (rel - index * WHEEL_SECTOR) / WHEEL_SECTOR
  const first = wheelEmotions[index % WHEEL_COUNT]
  const second = wheelEmotions[(index + 1) % WHEEL_COUNT]
  let w1 = 1
  let w2 = 0
  if (frac >= 0.75) {
    w1 = 0
    w2 = 1
  } else if (frac > 0.25) {
    const t = (frac - 0.25) * 2
    const c = Math.cos(t * HALF_PI)
    const s = Math.sin(t * HALF_PI)
    const maxW = c > s ? c : s
    w1 = c / maxW
    w2 = s / maxW
  }
  const v1 = Math.round(intensity * w1)
  const v2 = Math.round(intensity * w2)
  if (v1 > 0 && v2 > 0) {
    return v2 > v1 ? [grade(second, v2), grade(first, v1)] : [grade(first, v1), grade(second, v2)]
  }
  if (v1 > 0) return [grade(first, v1)]
  if (v2 > 0) return [grade(second, v2)]
  return []
}

export function constellationGrades(values: Record<string, number>, neutral = false): Grade[] {
  if (neutral) return [grade(neutralEmotion, 0)]
  const result: Grade[] = []
  for (let i = 0; i < constellationEmotions.length; i += 1) {
    const emotion = constellationEmotions[i]
    const value = values[emotion.id]
    if (value) {
      const clamped = value < 1 ? 1 : value > 10 ? 10 : Math.round(value)
      result.push({ id: emotion.id, name: emotion.name, color: emotion.color, value: clamped })
    }
  }
  if (result.length > 1) result.sort((a, b) => b.value - a.value)
  return result
}

export function validGrades(grades: Grade[]) {
  const len = grades.length
  if (len === 0) return false
  for (let i = 0; i < len; i += 1) {
    const { id, value } = grades[i]
    if (!Number.isInteger(value)) return false
    if (id === 'neutral') {
      if (value !== 0) return false
    } else if (value < 1 || value > 10) {
      return false
    }
  }
  return true
}

export function peakGrade(entry: Entry) {
  const grades = entry.grades
  let peak = grades[0]
  for (let i = 1; i < grades.length; i += 1) {
    if (grades[i].value > peak.value) peak = grades[i]
  }
  return peak
}

export const mergeWindowMinutes = 5

// Pure integer Howard Hinnant civil-days formula matching Math.floor(Date.UTC(...) / 60_000)
export function entryMinutes(entry: Pick<Entry, 'day' | 'time'>) {
  const d = entry.day
  const t = entry.time
  let y: number
  let m: number
  let day: number
  if (d.length === 10 && d.charCodeAt(4) === 45 && d.charCodeAt(7) === 45) {
    y = (d.charCodeAt(0) - 48) * 1000 + (d.charCodeAt(1) - 48) * 100 + (d.charCodeAt(2) - 48) * 10 + (d.charCodeAt(3) - 48)
    m = (d.charCodeAt(5) - 48) * 10 + (d.charCodeAt(6) - 48)
    day = (d.charCodeAt(8) - 48) * 10 + (d.charCodeAt(9) - 48)
  } else {
    const parts = d.split('-')
    y = Number(parts[0])
    m = Number(parts[1])
    day = Number(parts[2])
  }
  let hours = 0
  let minutes = 0
  if (t.length === 5 && t.charCodeAt(2) === 58) {
    hours = (t.charCodeAt(0) - 48) * 10 + (t.charCodeAt(1) - 48)
    minutes = (t.charCodeAt(3) - 48) * 10 + (t.charCodeAt(4) - 48)
  } else if (t) {
    const parts = t.split(':')
    hours = Number(parts[0]) || 0
    minutes = Number(parts[1]) || 0
  }
  if (m <= 2) y -= 1
  const era = Math.floor(y / 400)
  const yoe = y - era * 400
  const doy = Math.floor((153 * (m + (m > 2 ? -3 : 9)) + 2) / 5) + day - 1
  const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy
  const daysSinceEpoch = era * 146097 + doe - 719468
  return daysSinceEpoch * 1440 + hours * 60 + minutes
}

function mergeGrades(existing: Grade[], incoming: Grade[]): Grade[] {
  const byId = new Map<string, Grade>()
  for (let i = 0; i < existing.length; i += 1) byId.set(existing[i].id, existing[i])
  for (let i = 0; i < incoming.length; i += 1) byId.set(incoming[i].id, incoming[i])
  if (byId.size > 1 && byId.has('neutral')) byId.delete('neutral')
  const result = Array.from(byId.values())
  if (result.length > 1) result.sort((a, b) => b.value - a.value)
  return result
}

function mergeNotes(existing: string, incoming: string) {
  const a = existing.trim()
  const b = incoming.trim()
  if (!a) return b
  if (!b) return a
  if (a === b) return a
  return `${a}\n${b}`
}

export function mergeEntries(entries: Entry[], windowMinutes = mergeWindowMinutes): Entry[] {
  const len = entries.length
  if (len < 2) return entries

  // Fast O(N) path: already sorted and non-overlapping (common case on readJournal)
  let clean = true
  let prevMin = entryMinutes(entries[0])
  for (let i = 1; i < len; i += 1) {
    const curMin = entryMinutes(entries[i])
    if (curMin < prevMin || curMin - prevMin < windowMinutes) {
      clean = false
      break
    }
    prevMin = curMin
  }
  if (clean) return entries

  const ordered = new Array<{ entry: Entry; index: number; minutes: number }>(len)
  for (let i = 0; i < len; i += 1) {
    ordered[i] = { entry: entries[i], index: i, minutes: entryMinutes(entries[i]) }
  }
  ordered.sort((a, b) => a.minutes - b.minutes || a.index - b.index)

  const merged: Entry[] = []
  let anchorMinutes = -Infinity

  for (let i = 0; i < len; i += 1) {
    const { entry, minutes } = ordered[i]
    const lastIdx = merged.length - 1
    if (lastIdx >= 0 && minutes - anchorMinutes < windowMinutes) {
      const previous = merged[lastIdx]
      merged[lastIdx] = {
        ...previous,
        grades: mergeGrades(previous.grades, entry.grades),
        note: mergeNotes(previous.note, entry.note),
        ...(entry.point ? { point: entry.point } : {}),
      }
    } else {
      merged.push(entry)
      anchorMinutes = minutes
    }
  }

  return merged
}

export function groupEntries(entries: Entry[]) {
  const days = new Map<string, Entry[]>()
  for (let i = 0; i < entries.length; i += 1) {
    const entry = entries[i]
    let list = days.get(entry.day)
    if (!list) {
      list = [entry]
      days.set(entry.day, list)
    } else {
      list.push(entry)
    }
  }
  return days
}

export function summarizeDays(days: Map<string, Entry[]>) {
  const summaries = new Map<string, DaySummary>()
  for (const [key, entries] of days) {
    let strongest: Grade | null = null
    // Track top 3 unique emotion IDs by max value without sorting all grades
    const bestById = new Map<string, { color: string; value: number }>()
    for (let i = 0; i < entries.length; i += 1) {
      const grades = entries[i].grades
      for (let j = 0; j < grades.length; j += 1) {
        const g = grades[j]
        if (!strongest || g.value > strongest.value) strongest = g
        const prev = bestById.get(g.id)
        if (!prev || g.value > prev.value) bestById.set(g.id, { color: g.color, value: g.value })
      }
    }
    const topColors: [string, string][] = []
    if (bestById.size <= 3) {
      const arr = Array.from(bestById.entries())
      if (arr.length > 1) arr.sort((a, b) => b[1].value - a[1].value)
      for (let i = 0; i < arr.length; i += 1) topColors.push([arr[i][0], arr[i][1].color])
    } else {
      const arr = Array.from(bestById.entries()).sort((a, b) => b[1].value - a[1].value)
      for (let i = 0; i < 3; i += 1) topColors.push([arr[i][0], arr[i][1].color])
    }
    summaries.set(key, { count: entries.length, strongest, topColors })
  }
  return summaries
}

export const periods = [
  { id: 'week', label: 'Week' }, { id: 'month', label: 'Month' },
  { id: 'quarter', label: '3 months' }, { id: 'year', label: 'Year' },
] as const
export type Period = typeof periods[number]['id']

function getTrendFormatter(locale: string | undefined, mode: 'm' | 'w' | 'd') {
  const key = `${locale ?? ''}|${mode}`
  let fmt = trendFmtCache.get(key)
  if (!fmt) {
    fmt = new Intl.DateTimeFormat(
      locale,
      mode === 'm' ? { month: 'short' } : mode === 'w' ? { weekday: 'short' } : { day: 'numeric' },
    )
    trendFmtCache.set(key, fmt)
  }
  return fmt
}

export function trend(entries: Entry[], period: Period, emotionId: string, now: Date, weekStartsOn: number, locale?: string) {
  const year = now.getFullYear()
  const month = now.getMonth()
  const weekStart = shiftDays(now, -(now.getDay() - weekStartsOn + 7) % 7)
  const start = period === 'week' ? weekStart : new Date(year, period === 'year' ? 0 : month - (period === 'quarter' ? 2 : 0), 1)
  const end = period === 'week' ? shiftDays(start, 7) : new Date(year, period === 'year' ? 12 : month + 1, 1)
  const months = period === 'quarter' || period === 'year'
  const fmt = getTrendFormatter(locale, months ? 'm' : period === 'week' ? 'w' : 'd')
  const buckets = new Map<string, { label: string; sum: number; count: number }>()
  const startKey = months ? dateKey(start).slice(0, 7) : dateKey(start)
  let endKey = startKey

  for (let date = start; date < end; date = months ? new Date(date.getFullYear(), date.getMonth() + 1, 1) : shiftDays(date, 1)) {
    const full = dateKey(date)
    const bucketKey = months ? full.slice(0, 7) : full
    endKey = bucketKey
    buckets.set(bucketKey, { label: fmt.format(date), sum: 0, count: 0 })
  }

  for (let i = 0; i < entries.length; i += 1) {
    const entry = entries[i]
    const key = months ? entry.day.slice(0, 7) : entry.day
    if (key < startKey || key > endKey) continue
    const bucket = buckets.get(key)
    if (!bucket) continue
    const grades = entry.grades
    const glen = grades.length
    if (!emotionId) {
      if (glen === 0) continue
      let sum = 0
      for (let j = 0; j < glen; j += 1) sum += grades[j].value
      bucket.sum += sum / glen
      bucket.count += 1
    } else {
      let sum = 0
      let matched = 0
      for (let j = 0; j < glen; j += 1) {
        if (grades[j].id === emotionId) {
          sum += grades[j].value
          matched += 1
        }
      }
      if (matched === 0) continue
      bucket.sum += sum / matched
      bucket.count += 1
    }
  }

  const out: { day: string; label: string; value: number | null }[] = new Array(buckets.size)
  let idx = 0
  for (const [day, { label, sum, count }] of buckets) {
    out[idx++] = { day, label, value: count ? Math.round(10 * sum / count) / 10 : null }
  }
  return out
}

export function yearDays(year: number) {
  const isLeap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0
  const count = isLeap ? 366 : 365
  const dates: Date[] = new Array(count)
  for (let i = 0; i < count; i += 1) {
    dates[i] = new Date(year, 0, 1 + i)
  }
  return dates
}
