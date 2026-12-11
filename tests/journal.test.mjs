import assert from 'node:assert/strict'
import test from 'node:test'
import { parseBackup } from '../src/lib/backup.ts'
import { complexEmotions, coreEmotions, neutralEmotion } from '../src/lib/emotions.ts'
import { emotionLabel } from '../src/lib/i18n.ts'
import { constellationGrades, createId, dateKey, defaultJournal, grade, groupEntries, localTime, mergeEntries, monthGridWeeks, parseDay, pickerYears, shiftMonths, swipeMonthDirection, trend, validGrades, wheelGrades, yearDays } from '../src/lib/journal.ts'

test('the wheel grades Neutral at center, pure emotions on spokes, and 2-way blends at boundaries', () => {
  assert.deepEqual(wheelGrades({ x: 0, y: 0 }).map(({ id, value }) => [id, value]), [['neutral', 0]])
  const joyRad = (-30 * Math.PI) / 180
  assert.deepEqual(wheelGrades({ x: Math.cos(joyRad) * 0.5, y: Math.sin(joyRad) * 0.5 }).map(({ id, value }) => [id, value]), [['joy', 5]])
  // Boundary midway between Joy (-30°) and Calmness (30°) is 0°
  const blend = wheelGrades({ x: 0.8, y: 0 })
  assert.deepEqual(blend.map(({ id, value }) => [id, value]), [['joy', 8], ['calmness', 8]])
  assert.ok(validGrades(blend))
})

test('the constellation grades Neutral, pure emotions, and intentional mixes', () => {
  assert.deepEqual(constellationGrades({}, false), [])
  assert.deepEqual(constellationGrades({}, true).map(({ id, value }) => [id, value]), [['neutral', 0]])
  assert.deepEqual(constellationGrades({ joy: 5 }).map(({ id, value }) => [id, value]), [['joy', 5]])
  const mixed = constellationGrades({ sadness: 4, joy: 8 })
  assert.deepEqual(mixed.map(({ id, value }) => [id, value]), [['joy', 8], ['sadness', 4]])
  assert.ok(validGrades(mixed))
})

test('a save needs at least one valid grade', () => {
  for (const value of [0, -1, 11, 1.1, NaN]) assert.equal(validGrades([grade(coreEmotions[0], value)]), false)
  assert.equal(validGrades([]), false)
  assert.ok(validGrades([grade(coreEmotions[0], 1), grade(coreEmotions[1], 10)]))
  assert.ok(validGrades(wheelGrades({ x: 0, y: 0 })))
  assert.ok(validGrades(constellationGrades({}, true)))
})

test('date keys preserve local calendar days and leap years', () => {
  assert.equal(dateKey(parseDay('2024-02-29')), '2024-02-29')
  assert.equal(localTime(new Date(2024, 2, 1, 8, 3)), '08:03')
  assert.equal(yearDays(2024).length, 366)
  assert.equal(yearDays(2025).length, 365)
  assert.equal(dateKey(yearDays(2025).at(-1)), '2025-12-31')
})

test('trends include all check-ins per date and leave ungraded buckets empty', () => {
  const [joy, sadness] = coreEmotions
  const entries = [
    { day: '2025-12-31', grades: [grade(joy, 4)] },
    { day: '2026-01-04', grades: [grade(joy, 9), grade(sadness, 2)] },
    { day: '2026-01-04', grades: [grade(joy, 7)] },
  ]
  const now = parseDay('2026-01-04')
  const week = trend(entries, 'week', 'joy', now, 1)
  assert.equal(week[0].day, '2025-12-29')
  assert.equal(week[0].value, null)
  assert.equal(week[2].value, 4)
  assert.equal(week[6].value, 8)
  assert.equal(trend(entries, 'week', '', now, 0)[0].value, 6.3)
  assert.deepEqual(trend(entries, 'quarter', 'joy', now, 1).map(({ value }) => value), [null, 4, 8])
  assert.equal(groupEntries(entries).get('2026-01-04').length, 2)
})

test('calendar month shifting and swipe thresholds avoid month overflow and short drags', () => {
  assert.equal(dateKey(shiftMonths(parseDay('2026-01-31'), 1)), '2026-02-01')
  assert.equal(dateKey(shiftMonths(parseDay('2026-01-31'), -1)), '2025-12-01')
  assert.equal(dateKey(shiftMonths(parseDay('2026-12-15'), 1)), '2027-01-01')

  assert.equal(swipeMonthDirection(-60, 250), 1)
  assert.equal(swipeMonthDirection(60, 250), -1)
  assert.equal(swipeMonthDirection(-30, 60), 1)
  assert.equal(swipeMonthDirection(30, 60), -1)
  assert.equal(swipeMonthDirection(-20, 40), 0)
  assert.equal(swipeMonthDirection(-40, 300), 0)

  const years = pickerYears(2026, 2026, ['1970-05-01', '2026-11-30'])
  assert.equal(years[0], 2036)
  assert.equal(years.at(-1), 1970)

  const novWeeks = monthGridWeeks(parseDay('2026-11-01'), 1)
  assert.equal(novWeeks.length, 6)
  assert.equal(dateKey(novWeeks[0][0]), '2026-10-26')
  assert.equal(dateKey(novWeeks[5][6]), '2026-12-06')
})

test('mergeEntries merges entries within 5 minutes retroactively while preserving emotions and levels', () => {
  const [joy, sadness, anger] = coreEmotions
  const relief = complexEmotions.find((e) => e.id === 'relief')
  const entries = [
    { id: '1', day: '2026-04-10', time: '09:00', grades: [grade(joy, 6)], note: 'Morning walk' },
    { id: '2', day: '2026-04-10', time: '09:00', grades: [grade(relief, 8)], note: '' },
    { id: '3', day: '2026-04-10', time: '09:04', grades: [grade(joy, 9), grade(sadness, 3)], note: 'Feeling better' },
    { id: '4', day: '2026-04-10', time: '09:09', grades: [grade(anger, 5)], note: 'Separate entry' },
  ]
  const merged = mergeEntries(entries)
  assert.equal(merged.length, 2)
  assert.equal(merged[0].id, '1')
  assert.equal(merged[0].time, '09:00')
  assert.deepEqual(merged[0].grades.map(({ id, value }) => [id, value]), [['joy', 9], ['relief', 8], ['sadness', 3]])
  assert.equal(merged[0].note, 'Morning walk\nFeeling better')
  assert.equal(merged[1].id, '4')
  assert.deepEqual(merged[1].grades.map(({ id, value }) => [id, value]), [['anger', 5]])
  // Idempotent
  assert.deepEqual(mergeEntries(merged), merged)
})

test('mergeEntries handles midnight rollover, neutral replacement, and duplicate notes', () => {
  const [joy] = coreEmotions
  const entries = [
    { id: 'a', day: '2026-04-10', time: '23:58', grades: [grade(neutralEmotion, 0)], note: 'Late night' },
    { id: 'b', day: '2026-04-11', time: '00:01', grades: [grade(joy, 7)], note: 'Late night' },
  ]
  const merged = mergeEntries(entries)
  assert.equal(merged.length, 1)
  assert.equal(merged[0].day, '2026-04-10')
  assert.equal(merged[0].time, '23:58')
  assert.deepEqual(merged[0].grades.map(({ id, value }) => [id, value]), [['joy', 7]])
  assert.equal(merged[0].note, 'Late night')
})

test('mergeEntries matches incremental live saves and retroactive batch merges', () => {
  const [joy, sadness, anger] = coreEmotions
  const a = { id: 'a', day: '2026-04-10', time: '09:00', grades: [grade(joy, 6)], note: '' }
  const b = { id: 'b', day: '2026-04-10', time: '09:03', grades: [grade(sadness, 4)], note: '' }
  const c = { id: 'c', day: '2026-04-10', time: '09:06', grades: [grade(anger, 5)], note: '' }
  const batch = mergeEntries([a, b, c])
  const incremental = [a, b, c].reduce((acc, entry) => mergeEntries([...acc, entry]), [])
  assert.deepEqual(batch, incremental)
  assert.equal(batch.length, 2)
  assert.equal(mergeEntries(batch).length, batch.length)
  assert.equal(defaultJournal.settings.reminder.message, '')
})

test('createId generates unique UUIDs even when crypto.randomUUID is unavailable', () => {
  const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
  assert.match(createId(), uuidPattern)
  const original = globalThis.crypto
  Object.defineProperty(globalThis, 'crypto', {
    configurable: true,
    value: { getRandomValues: original.getRandomValues.bind(original) },
  })
  try {
    const first = createId()
    const second = createId()
    assert.match(first, uuidPattern)
    assert.match(second, uuidPattern)
    assert.notEqual(first, second)
  } finally {
    Object.defineProperty(globalThis, 'crypto', { configurable: true, value: original })
  }
})

test('all photo emotions exist and are localized in both Italian and English', () => {
  const all = [...coreEmotions, ...complexEmotions]
  const italianNames = new Set(all.map((emotion) => emotionLabel(emotion, 'it')))
  for (const expected of [
    'Allegria', 'Speranza', 'Stupore', 'Sollievo', 'Sicurezza', 'Soddisfazione',
    'Felicità', 'Passione', 'Entusiasmo', 'Agitazione', 'Coraggio', 'Orgoglio',
    'Calma', 'Curiosità', 'Riconoscenza', 'Tranquillità',
  ]) {
    assert.ok(italianNames.has(expected), `Missing Italian emotion: ${expected}`)
  }
  for (const emotion of all) {
    assert.ok(emotionLabel(emotion, 'en').length > 0)
    assert.ok(emotionLabel(emotion, 'it').length > 0)
  }
})

test('backup restore preserves entries, custom emotions and preferences and rejects malformed data', () => {
  const emotion = { id: 'my-emotion', name: 'My emotion', color: '#334455' }
  const entry = { id: 'first', day: '2020-03-01', time: '10:00', grades: [grade(emotion, 8)], note: 'Hello' }
  const journal = { ...defaultJournal, entries: [entry], emotions: [emotion] }
  const restore = changes => parseBackup(JSON.stringify({ version: 1, ...journal, ...changes }))
  assert.deepEqual(restore({}), journal)
  assert.throws(() => restore({ version: 2 }))
  assert.throws(() => restore({ entries: [entry, entry] }))
  assert.throws(() => restore({ entries: [{ ...entry, grades: [] }] }))
  assert.throws(() => restore({ entries: [{ ...entry, day: '2020-02-31' }] }))
  assert.throws(() => restore({ settings: { ...journal.settings, layout: [] } }))
})
