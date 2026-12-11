import { dateKey, parseDay, validGrades } from './journal.ts'
import type { Entry, Journal, Settings } from './journal.ts'
import type { Emotion } from './emotions.ts'

const validColor = (value: string) => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value)
const validTime = (value: string) => typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value)
const uniqueIds = (items: { id: string }[]) => new Set(items.map(item => item.id)).size === items.length

function validEmotion(item: Emotion) {
  return typeof item.id === 'string' && item.id.length > 0 && typeof item.name === 'string' && validColor(item.color)
}

function validEntry(entry: Entry, today: string) {
  const { id, day, time, note, grades, point } = entry
  return typeof id === 'string' && id.length > 0 && typeof day === 'string' &&
    dateKey(parseDay(day)) === day && day <= today && validTime(time) && typeof note === 'string' &&
    Array.isArray(grades) && validGrades(grades) && grades.every(validEmotion) && uniqueIds(grades) &&
    (point === undefined || (Number.isFinite(point.x) && Number.isFinite(point.y) && Math.hypot(point.x, point.y) <= 1.000001))
}

function validSettings(settings: Settings) {
  const { name, color, language, darkMode, weekStartsOn, layout, reminder } = settings
  return typeof name === 'string' && validColor(color) && ['it', 'en'].includes(language ?? 'it') &&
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
  if (version !== 1 || !Array.isArray(entries) || !entries.every(entry => validEntry(entry, today)) ||
      !uniqueIds(entries) || !Array.isArray(emotions) || !emotions.every(validEmotion) ||
      !uniqueIds(emotions) || !validSettings(settings)) {
    throw new Error('Invalid journal backup')
  }
  return { entries, settings, emotions }
}
