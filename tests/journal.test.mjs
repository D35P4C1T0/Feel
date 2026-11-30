import assert from 'node:assert/strict'
import test from 'node:test'
import { coreEmotions } from '../src/lib/emotions.ts'
import { constellationGrades, dateKey, grade, groupEntries, localTime, monthGridWeeks, parseDay, pickerYears, shiftMonths, swipeMonthDirection, trend, validGrades, wheelGrades, yearDays } from '../src/lib/journal.ts'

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
  assert.equal(trend(entries, 'week', '', now, 0)[0].value, 6)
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
