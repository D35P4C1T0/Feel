import { del, get, getMany, setMany, update } from 'idb-keyval'
import { defaultJournal, mergeEntries } from './journal'
import type { Entry, Journal, Settings } from './journal'
import type { Emotion } from './emotions'

const LEGACY_KEY = 'feel-journal-v1'
const ENTRIES_KEY = 'feel-entries-v1'
const EMOTIONS_KEY = 'feel-emotions-v1'
const SETTINGS_KEY = 'feel-settings-v1'

export async function readJournal(): Promise<Journal> {
  const [entries, emotions, settings] = (await getMany([
    ENTRIES_KEY,
    EMOTIONS_KEY,
    SETTINGS_KEY,
  ])) as [Entry[] | undefined, Emotion[] | undefined, Settings | undefined]

  if (entries !== undefined || settings !== undefined || emotions !== undefined) {
    const rawEntries = entries ?? defaultJournal.entries
    const merged = mergeEntries(rawEntries)
    if (merged !== rawEntries && merged.length !== rawEntries.length) {
      let nextEntries = merged
      await update<Entry[]>(ENTRIES_KEY, (current) => {
        nextEntries = mergeEntries(current ?? merged)
        return nextEntries
      })
      return {
        entries: nextEntries,
        emotions: emotions ?? defaultJournal.emotions,
        settings: settings ?? defaultJournal.settings,
      }
    }
    return {
      entries: merged,
      emotions: emotions ?? defaultJournal.emotions,
      settings: settings ?? defaultJournal.settings,
    }
  }

  // Seamless one-time migration from legacy monolithic key
  const legacy = await get<Journal>(LEGACY_KEY)
  if (!legacy) return defaultJournal
  const merged = mergeEntries(legacy.entries)
  const migrated: Journal = {
    entries: merged,
    emotions: legacy.emotions ?? defaultJournal.emotions,
    settings: legacy.settings ?? defaultJournal.settings,
  }
  await setMany([
    [ENTRIES_KEY, migrated.entries],
    [EMOTIONS_KEY, migrated.emotions],
    [SETTINGS_KEY, migrated.settings],
  ])
  await del(LEGACY_KEY).catch(() => {})
  return migrated
}

export async function readSettings(): Promise<Settings> {
  const stored = await get<Settings>(SETTINGS_KEY)
  if (stored) return stored
  const full = await readJournal()
  return full.settings
}

export async function writeSettings(change: (settings: Settings) => Settings): Promise<Settings> {
  let next = defaultJournal.settings
  await update<Settings>(SETTINGS_KEY, (current) => {
    next = change(current ?? defaultJournal.settings)
    return next
  })
  return next
}

export async function writeEntries(change: (entries: Entry[]) => Entry[]): Promise<Entry[]> {
  let next: Entry[] = defaultJournal.entries
  await update<Entry[]>(ENTRIES_KEY, (current) => {
    next = change(current ?? defaultJournal.entries)
    return next
  })
  return next
}

export async function writeEmotions(change: (emotions: Emotion[]) => Emotion[]): Promise<Emotion[]> {
  let next: Emotion[] = defaultJournal.emotions
  await update<Emotion[]>(EMOTIONS_KEY, (current) => {
    next = change(current ?? defaultJournal.emotions)
    return next
  })
  return next
}

export async function writeJournal(change: (journal: Journal) => Journal): Promise<Journal> {
  const current = await readJournal()
  const next = change(current)
  const writes: [IDBValidKey, unknown][] = []
  if (next.entries !== current.entries) writes.push([ENTRIES_KEY, next.entries])
  if (next.emotions !== current.emotions) writes.push([EMOTIONS_KEY, next.emotions])
  if (next.settings !== current.settings) writes.push([SETTINGS_KEY, next.settings])
  if (writes.length > 0) await setMany(writes)
  return next
}
