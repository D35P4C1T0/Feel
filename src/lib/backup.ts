import { dateKey, validGrades } from './journal.ts'
import type { Entry, Journal, Settings } from './journal.ts'
import type { Emotion } from './emotions.ts'

const HEX_COLOR_RE = /^#[0-9a-f]{6}$/i
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/
const DAYS_IN_MONTH = [0, 31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]

const validColor = (value: string) => typeof value === 'string' && HEX_COLOR_RE.test(value)
const validTime = (value: string) => typeof value === 'string' && TIME_RE.test(value)

function validDayString(day: string) {
  if (typeof day !== 'string' || day.length !== 10 || day.charCodeAt(4) !== 45 || day.charCodeAt(7) !== 45) return false
  for (let i = 0; i < 10; i += 1) {
    if (i === 4 || i === 7) continue
    const c = day.charCodeAt(i)
    if (c < 48 || c > 57) return false
  }
  const y = (day.charCodeAt(0) - 48) * 1000 + (day.charCodeAt(1) - 48) * 100 + (day.charCodeAt(2) - 48) * 10 + (day.charCodeAt(3) - 48)
  const m = (day.charCodeAt(5) - 48) * 10 + (day.charCodeAt(6) - 48)
  const d = (day.charCodeAt(8) - 48) * 10 + (day.charCodeAt(9) - 48)
  if (m < 1 || m > 12 || d < 1) return false
  const maxDay = m === 2 && ((y % 4 === 0 && y % 100 !== 0) || y % 400 === 0) ? 29 : DAYS_IN_MONTH[m]
  return d <= maxDay
}

function uniqueIds(items: { id: string }[]) {
  const len = items.length
  if (len <= 1) return true
  if (len === 2) return items[0].id !== items[1].id
  const seen = new Set<string>()
  for (let i = 0; i < len; i += 1) {
    const id = items[i].id
    if (seen.has(id)) return false
    seen.add(id)
  }
  return true
}

function validEmotion(item: Emotion) {
  return typeof item.id === 'string' && item.id.length > 0 && typeof item.name === 'string' && validColor(item.color)
}

function validEntry(entry: Entry, today: string) {
  const { id, day, time, note, grades, point } = entry
  if (typeof id !== 'string' || id.length === 0 || !validDayString(day) || day > today || !validTime(time) || typeof note !== 'string') {
    return false
  }
  if (!Array.isArray(grades) || !validGrades(grades) || !uniqueIds(grades)) return false
  for (let i = 0; i < grades.length; i += 1) {
    if (!validEmotion(grades[i])) return false
  }
  if (point !== undefined) {
    if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) return false
    if (point.x * point.x + point.y * point.y > 1.000002000001) return false
  }
  return true
}

function validSettings(settings: Settings) {
  const { name, color, language, darkMode, weekStartsOn, layout, reminder } = settings
  return typeof name === 'string' && validColor(color) && (language === undefined || language === 'it' || language === 'en') &&
    (darkMode === undefined || typeof darkMode === 'boolean') &&
    Number.isInteger(weekStartsOn) && weekStartsOn >= 0 && weekStartsOn <= 6 &&
    Array.isArray(layout) && layout.length === 2 && layout.some(item => item.id === 'entries') &&
    layout.some(item => item.id === 'calendar') && layout.every(item => typeof item.visible === 'boolean') &&
    layout.some(item => item.visible) && typeof reminder.message === 'string' &&
    typeof reminder.enabled === 'boolean' && validTime(reminder.time)
}

export function parseBackup(json: string): Journal {
  const { version, entries, settings, emotions } = JSON.parse(json) as Journal & { version: number }
  const today = dateKey(new Date())
  if (version !== 1 || !Array.isArray(entries) || !uniqueIds(entries) ||
      !Array.isArray(emotions) || !uniqueIds(emotions) || !validSettings(settings)) {
    throw new Error('Invalid journal backup')
  }
  for (let i = 0; i < entries.length; i += 1) {
    if (!validEntry(entries[i], today)) throw new Error('Invalid journal backup')
  }
  for (let i = 0; i < emotions.length; i += 1) {
    if (!validEmotion(emotions[i])) throw new Error('Invalid journal backup')
  }
  return { entries, settings, emotions }
}
