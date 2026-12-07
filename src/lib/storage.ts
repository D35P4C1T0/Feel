import { get, update } from 'idb-keyval'
import { defaultJournal, mergeEntries } from './journal'
import type { Journal } from './journal'

const key = 'feel-journal-v1'

export async function readJournal() {
  const stored = await get<Journal>(key)
  if (!stored) return defaultJournal
  const merged = mergeEntries(stored.entries)
  if (merged.length !== stored.entries.length) {
    let next: Journal = { ...stored, entries: merged }
    await update<Journal>(key, (current) => {
      const base = current ?? next
      next = { ...base, entries: mergeEntries(base.entries) }
      return next
    })
    return next
  }
  return stored
}

export async function writeJournal(change: (journal: Journal) => Journal) {
  let next = defaultJournal
  await update<Journal>(key, (current) => {
    next = change(current ?? defaultJournal)
    return next
  })
  return next
}
