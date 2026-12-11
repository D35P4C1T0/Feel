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

export function createId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const bytes = new Uint8Array(16)
    crypto.getRandomValues(bytes)
    bytes[6] = (bytes[6] & 0x0f) | 0x40
    bytes[8] = (bytes[8] & 0x3f) | 0x80
    const hex = [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('')
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 11)}`
}

export function dateKey(date: Date) {
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map((part) => String(part).padStart(2, '0')).join('-')
}

export function parseDay(day: string) {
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
  const weeks: Date[][] = []
  for (let week = 0; week < 6; week += 1) {
    const row: Date[] = []
    for (let offset = 0; offset < 7; offset += 1) {
      row.push(new Date(year, monthIndex, 1 - lead + week * 7 + offset))
    }
    weeks.push(row)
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
    const year = Number(key.slice(0, 4))
    if (!Number.isInteger(year)) continue
    if (year < min) min = year
    if (year > max) max = year
  }
  const years: number[] = []
  for (let year = max; year >= min; year -= 1) years.push(year)
  return years
}

export function localTime(date: Date) {
  return [date.getHours(), date.getMinutes()].map((part) => String(part).padStart(2, '0')).join(':')
}

export function displayTime(time: string, locale?: string) {
  const [hours, minutes] = time.split(':').map(Number)
  return new Intl.DateTimeFormat(locale, { hour: 'numeric', minute: '2-digit' })
    .format(new Date(2000, 0, 1, hours, minutes))
}

export function grade(emotion: Emotion, value: number): Grade {
  return { ...emotionValue(emotion), value }
}

export function wheelGrades({ x, y }: NonNullable<Entry['point']>): Grade[] {
  const radius = Math.min(1, Math.hypot(x, y))
  const intensity = Math.round(radius * 10)
  if (intensity < 1) return [grade(neutralEmotion, 0)]
  const deg = (Math.atan2(y, x) * 180) / Math.PI
  const sector = 360 / wheelEmotions.length
  const rel = ((deg + 30) % 360 + 360) % 360
  const index = Math.floor(rel / sector)
  const frac = (rel % sector) / sector
  const first = wheelEmotions[index % wheelEmotions.length]
  const second = wheelEmotions[(index + 1) % wheelEmotions.length]
  let w1 = 1
  let w2 = 0
  if (frac >= 0.75) {
    w1 = 0
    w2 = 1
  } else if (frac > 0.25) {
    const t = (frac - 0.25) / 0.5
    const c = Math.cos((t * Math.PI) / 2)
    const s = Math.sin((t * Math.PI) / 2)
    const maxW = Math.max(c, s)
    w1 = c / maxW
    w2 = s / maxW
  }
  const result: Grade[] = []
  const v1 = Math.round(intensity * w1)
  const v2 = Math.round(intensity * w2)
  if (v1 > 0) result.push(grade(first, v1))
  if (v2 > 0) result.push(grade(second, v2))
  return result.sort((a, b) => b.value - a.value)
}

export function constellationGrades(values: Record<string, number>, neutral = false): Grade[] {
  if (neutral) return [grade(neutralEmotion, 0)]
  return constellationEmotions
    .flatMap((emotion) => {
      const value = values[emotion.id]
      return value ? [grade(emotion, Math.max(1, Math.min(10, Math.round(value))))] : []
    })
    .sort((a, b) => b.value - a.value)
}

export function validGrades(grades: Grade[]) {
  return grades.length > 0 && grades.every(({ id, value }) =>
    Number.isInteger(value) && (id === 'neutral' ? value === 0 : value >= 1 && value <= 10))
}

export function peakGrade(entry: Entry) {
  return entry.grades.reduce((peak, current) => current.value > peak.value ? current : peak)
}

export const mergeWindowMinutes = 5

export function entryMinutes(entry: Pick<Entry, 'day' | 'time'>) {
  const [year, month, day] = entry.day.split('-').map(Number)
  const [hours, minutes] = entry.time.split(':').map(Number)
  return Math.floor(Date.UTC(year, month - 1, day, hours || 0, minutes || 0) / 60_000)
}

function mergeGrades(existing: Grade[], incoming: Grade[]): Grade[] {
  const byId = new Map<string, Grade>()
  for (const item of existing) byId.set(item.id, item)
  for (const item of incoming) byId.set(item.id, item)
  const nonNeutral = [...byId.values()].filter((item) => item.id !== 'neutral')
  if (nonNeutral.length > 0) return nonNeutral.sort((a, b) => b.value - a.value)
  return [...byId.values()]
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
  if (entries.length < 2) return entries
  const ordered = entries
    .map((entry, index) => ({ entry, index, minutes: entryMinutes(entry) }))
    .sort((a, b) => a.minutes - b.minutes || a.index - b.index)

  const merged: Entry[] = []
  let anchorMinutes = -Infinity

  for (const { entry, minutes } of ordered) {
    const previous = merged.at(-1)
    if (previous && minutes - anchorMinutes < windowMinutes) {
      merged[merged.length - 1] = {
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
  for (const entry of entries) {
    const day = days.get(entry.day) ?? []
    day.push(entry)
    days.set(entry.day, day)
  }
  return days
}

export const periods = [
  { id: 'week', label: 'Week' }, { id: 'month', label: 'Month' },
  { id: 'quarter', label: '3 months' }, { id: 'year', label: 'Year' },
] as const
export type Period = typeof periods[number]['id']

export function trend(entries: Entry[], period: Period, emotionId: string, now: Date, weekStartsOn: number, locale?: string) {
  const year = now.getFullYear()
  const month = now.getMonth()
  const weekStart = shiftDays(now, -(now.getDay() - weekStartsOn + 7) % 7)
  const start = period === 'week' ? weekStart : new Date(year, period === 'year' ? 0 : month - (period === 'quarter' ? 2 : 0), 1)
  const end = period === 'week' ? shiftDays(start, 7) : new Date(year, period === 'year' ? 12 : month + 1, 1)
  const months = period === 'quarter' || period === 'year'
  const buckets = new Map<string, { label: string; sum: number; count: number }>()

  for (let date = start; date < end; date = months ? new Date(date.getFullYear(), date.getMonth() + 1, 1) : shiftDays(date, 1)) {
    const label = new Intl.DateTimeFormat(locale, months ? { month: 'short' } : period === 'week'
      ? { weekday: 'short' } : { day: 'numeric' }).format(date)
    buckets.set(dateKey(date).slice(0, months ? 7 : 10), { label, sum: 0, count: 0 })
  }
  for (const entry of entries) {
    const bucket = buckets.get(entry.day.slice(0, months ? 7 : 10))
    if (!bucket) continue
    const values = entry.grades.filter(g => !emotionId || g.id === emotionId)
    if (!values.length) continue
    bucket.sum += values.reduce((sum, g) => sum + g.value, 0) / values.length
    bucket.count++
  }

  return [...buckets].map(([day, { label, sum, count }]) => ({
    day, label, value: count ? Math.round(10 * sum / count) / 10 : null,
  }))
}

export function yearDays(year: number) {
  const dates = []
  for (let day = new Date(year, 0, 1); day.getFullYear() === year; day = shiftDays(day, 1)) {
    dates.push(day)
  }
  return dates
}
