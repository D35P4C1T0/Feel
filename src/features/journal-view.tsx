import { memo, useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties, KeyboardEvent, PointerEvent } from 'react'
import { ArrowRight, ChevronDown, ChevronLeft, ChevronRight, Clock3, NotebookPen, Pencil, Plus, Trash2 } from 'lucide-react'
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogMedia, AlertDialogTitle } from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Empty, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty'
import { Input } from '@/components/ui/input'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import {
  cachedDateFormatter,
  dateKey,
  displayTime,
  monthGridWeeks,
  parseDay,
  pickerYears,
  shiftDays,
  shiftMonths,
  swipeMonthDirection,
} from '@/lib/journal'
import type { DaySummary, Entry, Settings } from '@/lib/journal'
import { EmotionIcon } from '@/components/emotion-icon'
import { emotionStyle } from '@/lib/emotions'
import { emotionLabel, getMessages, localeOf } from '@/lib/i18n'
import type { Language } from '@/lib/i18n'

// Shared font-readiness tracker & ResizeObserver for EntryNote (eliminates per-note document.fonts.ready layout flushes!)
let fontsLoaded = typeof document !== 'undefined' && document.fonts?.status === 'loaded'
const fontReadyListeners = new Set<() => void>()
if (typeof document !== 'undefined' && !fontsLoaded && document.fonts?.ready) {
  void document.fonts.ready.then(() => {
    fontsLoaded = true
    for (const cb of fontReadyListeners) cb()
    fontReadyListeners.clear()
  })
}

let sharedNoteObserver: ResizeObserver | null = null
const noteCallbacks = new WeakMap<Element, () => void>()
function observeNoteElement(el: Element, cb: () => void) {
  if (!sharedNoteObserver && typeof ResizeObserver !== 'undefined') {
    sharedNoteObserver = new ResizeObserver((entries) => {
      for (let i = 0; i < entries.length; i += 1) {
        noteCallbacks.get(entries[i].target)?.()
      }
    })
  }
  noteCallbacks.set(el, cb)
  sharedNoteObserver?.observe(el)
  return () => {
    noteCallbacks.delete(el)
    sharedNoteObserver?.unobserve(el)
  }
}

const MonthCaptionPicker = memo(function MonthCaptionPicker({
  days,
  language,
  day,
  month,
  today,
  onDay,
  onMonth,
  pickerOpen,
  setPickerOpen,
}: {
  days: Map<string, Entry[]>
  language: Language
  day: string
  month: Date
  today: Date
  onDay: (date: Date) => void
  onMonth: (date: Date) => void
  pickerOpen: boolean
  setPickerOpen: (open: boolean) => void
}) {
  const t = getMessages(language).journal
  const locale = localeOf(language)
  const [pickerYear, setPickerYear] = useState(() => month.getFullYear())
  const [dateDraft, setDateDraft] = useState(day)

  const monthNames = useMemo(() => {
    const shortFmt = cachedDateFormatter(locale, 'month-short', { month: 'short' })
    const longFmt = cachedDateFormatter(locale, 'month-long', { month: 'long' })
    return Array.from({ length: 12 }, (_, index) => {
      const sample = new Date(2024, index, 1)
      const short = shortFmt.format(sample).replace(/\.$/, '')
      const long = longFmt.format(sample)
      return {
        index,
        short: short.charAt(0).toUpperCase() + short.slice(1),
        long: long.charAt(0).toUpperCase() + long.slice(1),
      }
    })
  }, [locale])

  const years = useMemo(
    () => (pickerOpen ? pickerYears(pickerYear, today.getFullYear(), days.keys()) : []),
    [days, pickerOpen, pickerYear, today],
  )

  const loggedMonths = useMemo(() => {
    const set = new Set<number>()
    if (!pickerOpen) return set
    const prefix = `${String(pickerYear).padStart(4, '0')}-`
    for (const key of days.keys()) {
      if (key.startsWith(prefix)) set.add((key.charCodeAt(5) - 48) * 10 + (key.charCodeAt(6) - 48) - 1)
    }
    return set
  }, [days, pickerOpen, pickerYear])

  const captionText = useMemo(() => {
    const raw = cachedDateFormatter(locale, 'month-year', { month: 'long', year: 'numeric' }).format(month)
    return raw.charAt(0).toUpperCase() + raw.slice(1)
  }, [locale, month])

  function handleOpenChange(open: boolean) {
    if (open) {
      setPickerYear(month.getFullYear())
      setDateDraft(day)
    }
    setPickerOpen(open)
  }

  function applyDateValue(value: string) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
    const parsed = parseDay(value)
    const year = parsed.getFullYear()
    if (parsed > today || year < 1900 || year > 2100 || dateKey(parsed) !== value) return false
    onDay(parsed)
    setPickerYear(year)
    return true
  }

  return (
    <div className="rdp-month_caption">
      <span className="sr-only" role="status" aria-live="polite">{captionText}</span>
      <Popover open={pickerOpen} onOpenChange={handleOpenChange}>
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            className="month-picker-trigger"
            aria-label={`${captionText}, ${t.chooseMonth}`}
          >
            <span key={captionText} className="rdp-caption_label caption-fade">{captionText}</span>
            <ChevronDown className="month-picker-chevron" aria-hidden />
          </Button>
        </PopoverTrigger>
        <PopoverContent className="month-picker-popover" align="center" sideOffset={8} collisionPadding={12}>
          <div className="month-picker-year-bar">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={t.previousYear}
              onClick={() => setPickerYear((current) => current - 1)}
            >
              <ChevronLeft />
            </Button>
            <NativeSelect
              aria-label={t.year}
              className="month-picker-year-select"
              value={pickerYear}
              onChange={(event) => setPickerYear(Number(event.target.value))}
            >
              {years.map((value) => (
                <NativeSelectOption key={value} value={value}>{value}</NativeSelectOption>
              ))}
            </NativeSelect>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={t.nextYear}
              onClick={() => setPickerYear((current) => current + 1)}
            >
              <ChevronRight />
            </Button>
          </div>
          <div className="month-picker-grid">
            {monthNames.map(({ index, short, long }) => {
              const isSelected = pickerYear === month.getFullYear() && index === month.getMonth()
              const isCurrent = pickerYear === today.getFullYear() && index === today.getMonth()
              const hasEntries = loggedMonths.has(index)
              return (
                <Button
                  key={index}
                  type="button"
                  disabled={new Date(pickerYear, index, 1) > today}
                  variant={isSelected ? 'default' : 'ghost'}
                  className="month-picker-cell"
                  data-current={isCurrent || undefined}
                  aria-pressed={isSelected}
                  aria-label={`${long} ${pickerYear}`}
                  onClick={() => {
                    onMonth(new Date(pickerYear, index, 1))
                    setPickerOpen(false)
                  }}
                >
                  <span>{short}</span>
                  {hasEntries && <span className="month-picker-dot" aria-hidden />}
                </Button>
              )
            })}
          </div>
          <form
            className="month-picker-date-form"
            onSubmit={(event) => {
              event.preventDefault()
              if (applyDateValue(dateDraft)) setPickerOpen(false)
            }}
          >
            <div className="month-picker-date-wrap">
              <Input
                type="date"
                className="month-picker-date-input"
                aria-label={t.jumpToDate}
                value={dateDraft}
                onChange={(event) => {
                  const value = event.target.value
                  setDateDraft(value)
                  applyDateValue(value)
                }}
              />
            </div>
            <Button type="submit" variant="secondary" size="icon-lg" className="month-picker-date-submit" aria-label={t.applyDate}>
              <ArrowRight />
            </Button>
          </form>
        </PopoverContent>
      </Popover>
    </div>
  )
})

const GhostMonthGrid = memo(function GhostMonthGrid({
  side,
  month,
  weekStartsOn,
  weekdays,
  daySummaries,
  selectedDay,
  todayKey,
}: {
  side: 'prev' | 'next'
  month: Date
  weekStartsOn: Settings['weekStartsOn']
  weekdays: string[]
  daySummaries: Map<string, DaySummary>
  selectedDay: string
  todayKey: string
}) {
  const weeks = useMemo(() => monthGridWeeks(month, weekStartsOn), [month, weekStartsOn])
  const activeMonth = month.getMonth()

  return (
    <table className="rdp-month_grid calendar-ghost-grid" data-side={side} aria-hidden="true">
      <thead>
        <tr className="rdp-weekdays">
          {weekdays.map((label, index) => (
            <th key={index} className="rdp-weekday">{label}</th>
          ))}
        </tr>
      </thead>
      <tbody className="rdp-weeks">
        {weeks.map((week, weekIndex) => (
          <tr key={weekIndex} className="rdp-week">
            {week.map((cell) => {
              const key = dateKey(cell)
              const outside = cell.getMonth() !== activeMonth
              const isToday = key === todayKey
              const isSelected = key === selectedDay
              const summary = daySummaries.get(key)
              return (
                <td
                  key={key}
                  className={`rdp-day${outside ? ' rdp-outside' : ''}${isToday ? ' rdp-today' : ''}`}
                >
                  <div
                    className="calendar-ghost-day"
                    data-day={key}
                    data-selected-single={isSelected || undefined}
                  >
                    <span className="day-number">{cell.getDate()}</span>
                    {summary?.topColors.length ? (
                      <span className="dots" aria-hidden>
                        {summary.topColors.map(([id, color]) => (
                          <span key={id} className="day-dot" style={emotionStyle(color)} />
                        ))}
                      </span>
                    ) : null}
                  </div>
                </td>
              )
            })}
          </tr>
        ))}
      </tbody>
    </table>
  )
})

const NativeCalendar = memo(function NativeCalendar({
  days,
  daySummaries,
  language,
  day,
  month,
  today,
  todayKey,
  weekStartsOn,
  onDay,
  onMonth,
  onSwipe,
  endMonth,
  pickerOpen,
  setPickerOpen,
}: {
  days: Map<string, Entry[]>
  daySummaries: Map<string, DaySummary>
  language: Language
  day: string
  month: Date
  today: Date
  todayKey: string
  weekStartsOn: Settings['weekStartsOn']
  onDay: (date: Date) => void
  onMonth: (date: Date) => void
  onSwipe: (date: Date) => void
  endMonth: Date
  pickerOpen: boolean
  setPickerOpen: (open: boolean) => void
}) {
  const t = getMessages(language).journal
  const locale = localeOf(language)
  const viewportRef = useRef<HTMLDivElement>(null)
  const trackRef = useRef<HTMLDivElement>(null)
  const [showGhosts, setShowGhosts] = useState(false)
  const swipeRef = useRef<{
    pointerId: number
    startX: number
    startY: number
    startTime: number
    axis: 'none' | 'x' | 'y'
    dx: number
    stride: number
  } | null>(null)
  const activeAnimRef = useRef<Animation | null>(null)
  const suppressClickRef = useRef(false)
  const monthIndex = month.getFullYear() * 12 + month.getMonth()
  const prevMonthIndexRef = useRef(monthIndex)

  const prevMonth = useMemo(() => shiftMonths(month, -1), [month])
  const nextMonth = useMemo(() => shiftMonths(month, 1), [month])
  const weeks = useMemo(() => monthGridWeeks(month, weekStartsOn), [month, weekStartsOn])
  const activeMonth = month.getMonth()

  const weekdays = useMemo(() => {
    const fmt = cachedDateFormatter(locale, 'weekday-short', { weekday: 'short' })
    const sunday = new Date(2023, 0, 1)
    return Array.from({ length: 7 }, (_, offset) =>
      fmt.format(new Date(sunday.getFullYear(), sunday.getMonth(), sunday.getDate() + ((weekStartsOn + offset) % 7))),
    )
  }, [locale, weekStartsOn])

  const dayAriaFmt = useMemo(
    () => cachedDateFormatter(locale, 'day-aria', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }),
    [locale],
  )

  const endMonthIndex = endMonth.getFullYear() * 12 + endMonth.getMonth()
  const canGoNext = monthIndex < endMonthIndex

  useLayoutEffect(() => {
    const previous = prevMonthIndexRef.current
    prevMonthIndexRef.current = monthIndex
    const track = trackRef.current
    if (previous === monthIndex || !track) return

    if (activeAnimRef.current) {
      activeAnimRef.current.cancel()
      activeAnimRef.current = null
      track.style.transform = ''
      return
    }

    if (typeof track.animate !== 'function') return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const direction = monthIndex > previous ? 1 : -1
    track.animate(
      [
        { transform: `translate3d(${direction * 28}px, 0, 0)`, opacity: 0.45 },
        { transform: 'translate3d(0, 0, 0)', opacity: 1 },
      ],
      { duration: 190, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
    )
  }, [monthIndex])

  function measureStride() {
    const width = trackRef.current?.clientWidth ?? viewportRef.current?.clientWidth ?? 320
    return width + 16
  }

  function handlePointerDown(event: PointerEvent<HTMLDivElement>) {
    if (pickerOpen || swipeRef.current) return
    if (event.pointerType === 'mouse' && event.button !== 0) return
    if (activeAnimRef.current) {
      activeAnimRef.current.finish()
      return
    }
    swipeRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      startTime: performance.now(),
      axis: 'none',
      dx: 0,
      stride: measureStride(),
    }
  }

  function handlePointerMove(event: PointerEvent<HTMLDivElement>) {
    const swipe = swipeRef.current
    if (!swipe || swipe.pointerId !== event.pointerId) return
    const dx = event.clientX - swipe.startX
    const dy = event.clientY - swipe.startY
    if (swipe.axis === 'none') {
      if (dx * dx + dy * dy < 64) return
      if (Math.abs(dy) >= Math.abs(dx)) {
        swipe.axis = 'y'
        return
      }
      swipe.axis = 'x'
      suppressClickRef.current = true
      setShowGhosts(true)
      if (event.pointerType !== 'touch') {
        try { event.currentTarget.setPointerCapture(event.pointerId) } catch { /* ignore */ }
      }
    }
    if (swipe.axis !== 'x') return
    const clamped = Math.max(-swipe.stride, Math.min(swipe.stride, dx))
    swipe.dx = clamped
    const track = trackRef.current
    if (track) track.style.transform = `translate3d(${clamped}px, 0, 0)`
  }

  function finishSwipe(event: PointerEvent<HTMLDivElement>, cancelled: boolean) {
    const swipe = swipeRef.current
    if (!swipe || swipe.pointerId !== event.pointerId) return
    swipeRef.current = null
    if (event.pointerType !== 'touch' && event.currentTarget.hasPointerCapture(event.pointerId)) {
      try { event.currentTarget.releasePointerCapture(event.pointerId) } catch { /* ignore */ }
    }
    if (swipe.axis !== 'x') return
    window.setTimeout(() => { suppressClickRef.current = false }, 0)

    const track = trackRef.current
    if (!track) {
      setShowGhosts(false)
      return
    }
    const dx = cancelled ? 0 : Math.max(-swipe.stride, Math.min(swipe.stride, event.clientX - swipe.startX))
    const elapsed = performance.now() - swipe.startTime
    const byDistance = Math.abs(dx) >= swipe.stride * 0.28 ? (dx < 0 ? 1 : -1) : 0
    const rawDir = cancelled ? 0 : (swipeMonthDirection(dx, elapsed) || byDistance)
    const direction = rawDir === 1 && !canGoNext ? 0 : rawDir
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches

    if (direction !== 0) {
      if (reducedMotion || typeof track.animate !== 'function') {
        track.style.transform = ''
        setShowGhosts(false)
        onSwipe(shiftMonths(month, direction))
        return
      }
      const targetX = -direction * swipe.stride
      const remaining = Math.abs(targetX - dx)
      const duration = Math.max(120, Math.min(230, Math.round((remaining / swipe.stride) * 230)))
      const anim = track.animate(
        [
          { transform: `translate3d(${dx}px, 0, 0)` },
          { transform: `translate3d(${targetX}px, 0, 0)` },
        ],
        { duration, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'forwards' },
      )
      activeAnimRef.current = anim
      anim.onfinish = () => {
        if (activeAnimRef.current !== anim) return
        activeAnimRef.current = null
        anim.cancel()
        track.style.transform = ''
        setShowGhosts(false)
        onSwipe(shiftMonths(month, direction))
      }
      return
    }

    if (reducedMotion || typeof track.animate !== 'function' || dx === 0) {
      track.style.transform = ''
      setShowGhosts(false)
      return
    }
    const snapBack = track.animate(
      [
        { transform: `translate3d(${dx}px, 0, 0)` },
        { transform: 'translate3d(0, 0, 0)' },
      ],
      { duration: 180, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
    )
    track.style.transform = ''
    snapBack.onfinish = () => {
      if (track.style.transform) track.style.transform = ''
      setShowGhosts(false)
    }
  }

  function handleDayKeyDown(event: KeyboardEvent<HTMLButtonElement>, cell: Date) {
    let next: Date
    if (event.key === 'ArrowLeft') next = shiftDays(cell, -1)
    else if (event.key === 'ArrowRight') next = shiftDays(cell, 1)
    else if (event.key === 'ArrowUp') next = shiftDays(cell, -7)
    else if (event.key === 'ArrowDown') next = shiftDays(cell, 7)
    else if (event.key === 'PageUp') next = shiftMonths(cell, -1)
    else if (event.key === 'PageDown') next = shiftMonths(cell, 1)
    else return
    event.preventDefault()
    if (next > today) next = today
    const targetKey = dateKey(next)
    onDay(next)
    requestAnimationFrame(() => {
      viewportRef.current?.querySelector<HTMLButtonElement>(`button[data-day="${targetKey}"]`)?.focus({ preventScroll: true })
    })
  }

  return (
    <div data-slot="calendar" className="journal-calendar">
      <div className="rdp-months">
        <nav className="rdp-nav">
          <button
            type="button"
            className="rdp-button_previous"
            aria-label={language === 'it' ? 'Mese precedente' : 'Go to the Previous Month'}
            onClick={() => onSwipe(prevMonth)}
          >
            <ChevronLeft className="size-4" aria-hidden />
          </button>
          <button
            type="button"
            className="rdp-button_next"
            aria-label={language === 'it' ? 'Mese successivo' : 'Go to the Next Month'}
            disabled={!canGoNext}
            onClick={() => onSwipe(nextMonth)}
          >
            <ChevronRight className="size-4" aria-hidden />
          </button>
        </nav>
        <div className="rdp-month">
          <MonthCaptionPicker
            days={days}
            language={language}
            day={day}
            month={month}
            today={today}
            onDay={onDay}
            onMonth={onMonth}
            pickerOpen={pickerOpen}
            setPickerOpen={setPickerOpen}
          />
          <div
            ref={viewportRef}
            className="calendar-grid-viewport"
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={(event) => finishSwipe(event, false)}
            onPointerCancel={(event) => finishSwipe(event, true)}
            onClickCapture={(event) => {
              if (!suppressClickRef.current) return
              event.preventDefault()
              event.stopPropagation()
              suppressClickRef.current = false
            }}
          >
            <div ref={trackRef} className="calendar-grid-track">
              {showGhosts && (
                <GhostMonthGrid
                  side="prev"
                  month={prevMonth}
                  weekStartsOn={weekStartsOn}
                  weekdays={weekdays}
                  daySummaries={daySummaries}
                  selectedDay={day}
                  todayKey={todayKey}
                />
              )}
              <table className="rdp-month_grid" role="grid">
                <thead>
                  <tr className="rdp-weekdays">
                    {weekdays.map((label, index) => (
                      <th key={index} scope="col" className="rdp-weekday">{label}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="rdp-weeks">
                  {weeks.map((week, weekIndex) => (
                    <tr key={weekIndex} className="rdp-week">
                      {week.map((cell) => {
                        const key = dateKey(cell)
                        const outside = cell.getMonth() !== activeMonth
                        const isToday = key === todayKey
                        const isSelected = key === day
                        const isFuture = key > todayKey
                        const summary = daySummaries.get(key)
                        const baseLabel = dayAriaFmt.format(cell)
                        const ariaLabel = summary?.strongest
                          ? `${baseLabel}, ${t.checkInCount(summary.count)}, ${emotionLabel(summary.strongest, language)}`
                          : baseLabel
                        return (
                          <td
                            key={key}
                            className={`rdp-day${outside ? ' rdp-outside' : ''}${isToday ? ' rdp-today' : ''}`}
                            data-selected={isSelected || undefined}
                          >
                            <button
                              type="button"
                              disabled={isFuture}
                              tabIndex={isSelected ? 0 : -1}
                              data-day={key}
                              data-selected-single={isSelected || undefined}
                              aria-label={ariaLabel}
                              aria-pressed={isSelected}
                              onClick={() => onDay(cell)}
                              onKeyDown={(event) => handleDayKeyDown(event, cell)}
                            >
                              <span className="day-number">{cell.getDate()}</span>
                              {summary?.topColors.length ? (
                                <span className="dots" aria-hidden>
                                  {summary.topColors.map(([id, color]) => (
                                    <span key={id} className="day-dot" style={emotionStyle(color)} />
                                  ))}
                                </span>
                              ) : null}
                            </button>
                          </td>
                        )
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
              {showGhosts && (
                <GhostMonthGrid
                  side="next"
                  month={nextMonth}
                  weekStartsOn={weekStartsOn}
                  weekdays={weekdays}
                  daySummaries={daySummaries}
                  selectedDay={day}
                  todayKey={todayKey}
                />
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
})

const EntryNote = memo(function EntryNote({ note, language }: { note: string; language: Language }) {
  const t = getMessages(language).journal
  const id = useId()
  const text = useRef<HTMLParagraphElement>(null)
  const [expanded, setExpanded] = useState(false)
  const [canExpand, setCanExpand] = useState(false)

  useEffect(() => {
    const paragraph = text.current
    if (!paragraph) return
    let frame = 0
    const measure = () => {
      if (frame) return
      frame = window.requestAnimationFrame(() => {
        frame = 0
        if (!paragraph.isConnected) return
        // When collapsed, -webkit-line-clamp: 2 already sets clientHeight to 2 lines — zero getComputedStyle() needed!
        const next = paragraph.scrollHeight > paragraph.clientHeight + 1
        setCanExpand((prev) => (prev === next ? prev : next))
      })
    }
    const unobserve = observeNoteElement(paragraph, measure)
    if (!fontsLoaded) fontReadyListeners.add(measure)
    return () => {
      if (frame) window.cancelAnimationFrame(frame)
      unobserve()
      fontReadyListeners.delete(measure)
    }
  }, [note])

  return (
    <>
      <p ref={text} id={id} className="entry-note" data-expanded={expanded}>{note}</p>
      {canExpand && (
        <Button variant="link" size="sm" className="entry-note-toggle" aria-expanded={expanded}
          aria-controls={id} onClick={() => setExpanded(!expanded)}>
          {expanded ? t.showLess : t.showMore}
        </Button>
      )}
    </>
  )
})

export const JournalView = memo(function JournalView({
  onEdit,
  day,
  month,
  onDay,
  onMonth,
  onDelete,
  onLog,
  days,
  daySummaries,
  layout: layoutSetting,
  weekStartsOn,
  today,
  todayKey,
  language,
}: {
  day: string
  month: Date
  onDay: (date: Date) => void
  onMonth: (date: Date) => void
  onEdit: (entry: Entry) => void
  onDelete: (id: string) => Promise<boolean>
  onLog: () => void
  days: Map<string, Entry[]>
  daySummaries: Map<string, DaySummary>
  layout: Settings['layout']
  weekStartsOn: Settings['weekStartsOn']
  today: Date
  todayKey: string
  language: Language
}) {
  const t = getMessages(language).journal
  const locale = localeOf(language)
  const [week, setWeek] = useState(() => localStorage.getItem('feel-week') !== 'false')
  const [deleteTarget, setDeleteTarget] = useState<Entry | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState(false)
  const [pickerOpen, setPickerOpen] = useState(false)
  const deleteTrigger = useRef<HTMLButtonElement>(null)
  const dayHeading = useRef<HTMLHeadingElement>(null)

  const navigateMonth = useCallback((next: Date) => {
    if (week && matchMedia('(max-width:720px)').matches) {
      const proposed = shiftDays(parseDay(day), next < new Date(month.getFullYear(), month.getMonth(), 1) ? -7 : 7)
      onDay(proposed > today ? today : proposed)
    } else {
      onMonth(next)
    }
  }, [day, month, onDay, onMonth, today, week])

  const dayEntries = days.get(day)
  const entries = useMemo(() => {
    if (!dayEntries || dayEntries.length === 0) return []
    if (dayEntries.length === 1) return dayEntries
    return [...dayEntries].sort((a, b) => (b.time < a.time ? -1 : b.time > a.time ? 1 : 0))
  }, [dayEntries])

  const date = useMemo(() => parseDay(day), [day])
  const isToday = day === todayKey
  const layout = useMemo(() => layoutSetting.filter(({ visible }) => visible), [layoutSetting])

  const monthPrefix = useMemo(() => dateKey(month).slice(0, 7), [month])
  const monthEntries = useMemo(() => {
    let count = 0
    for (const key of days.keys()) {
      if (key.startsWith(monthPrefix)) count += 1
    }
    return count
  }, [days, monthPrefix])

  const endMonth = useMemo(
    () => (week && typeof matchMedia === 'function' && matchMedia('(max-width:720px)').matches && day < todayKey ? shiftMonths(today, 1) : today),
    [day, today, todayKey, week],
  )

  const capitalizedWeekday = useMemo(() => {
    const weekdayTitle = cachedDateFormatter(locale, 'weekday-long', { weekday: 'long' }).format(date)
    return weekdayTitle.charAt(0).toUpperCase() + weekdayTitle.slice(1)
  }, [date, locale])

  const formattedSelectedDate = useMemo(
    () => cachedDateFormatter(locale, 'selected-date', { month: 'long', day: 'numeric', year: 'numeric' }).format(date),
    [date, locale],
  )

  async function confirmDelete() {
    if (!deleteTarget || deleting) return
    setDeleting(true)
    setDeleteError(false)
    if (await onDelete(deleteTarget.id)) setDeleteTarget(null)
    else setDeleteError(true)
    setDeleting(false)
  }

  return (
    <div className={`journal-grid ${layout.length === 1 ? 'journal-grid-single' : ''}`}>
      {layout.map(({ id }) => id === 'calendar' ? (
        <Card key={id} className={'panel calendar-panel ' + (week ? 'compact' : '')}>
          <NativeCalendar
            days={days}
            daySummaries={daySummaries}
            language={language}
            day={day}
            month={month}
            today={today}
            todayKey={todayKey}
            weekStartsOn={weekStartsOn}
            onDay={onDay}
            onMonth={onMonth}
            onSwipe={navigateMonth}
            endMonth={endMonth}
            pickerOpen={pickerOpen}
            setPickerOpen={setPickerOpen}
          />
          <div className="calendar-footer">
            <Button variant="ghost" className="today-button" onClick={() => { onMonth(today); onDay(today) }}>{t.today}</Button>
            <button className="week-toggle" aria-expanded={!week} onClick={() => { localStorage.setItem('feel-week', String(!week)); setWeek(!week) }}>{language === 'it' ? (week ? 'Mostra mese' : 'Mostra settimana') : (week ? 'Show month' : 'Show week')}<ChevronDown size={16} /></button>
            <span>{t.daysLogged(monthEntries)}</span>
          </div>
        </Card>
      ) : (
        <Card key={id} className="panel entries-panel">
          <div className="panel-topline">
            <p className="panel-kicker"><NotebookPen /> {t.dayEntries}</p>
            <Button variant="ghost" size="sm" className="today-button" onClick={onLog}><Plus size={15} /> {t.log}</Button>
          </div>
          <h2 ref={dayHeading} tabIndex={-1}>{isToday ? t.today : capitalizedWeekday}</h2>
          <p className="selected-date"><time dateTime={day}>{formattedSelectedDate}</time></p>
          {entries.length ? (
            <ol key={day} className="entry-list">
              {entries.map((entry, index) => {
                const formattedTime = displayTime(entry.time, locale)
                return (
                  <li className="edit-content" onClick={event => {
                    if (!(event.target as Element).closest('button')) onEdit(entry)
                  }} key={entry.id} style={{ '--stagger': Math.min(index, 5) } as CSSProperties}>
                    <div className="entry-head">
                      <div className="entry-time"><Clock3 size={14} /> <time dateTime={`${day}T${entry.time}`}>{formattedTime}</time></div>
                      <Button variant="ghost" size="icon-sm" className="ml-auto"
                        aria-label={(language === 'it' ? 'Modifica ' : 'Edit ') + entry.time} onClick={() => onEdit(entry)}>
                        <Pencil />
                      </Button>
                      <Button variant="ghost" size="icon-sm" className="entry-delete" aria-haspopup="dialog"
                        aria-label={t.deleteAria(formattedTime)} onClick={(event) => {
                          deleteTrigger.current = event.currentTarget
                          setDeleteError(false)
                          setDeleteTarget(entry)
                        }}><Trash2 aria-hidden /></Button>
                    </div>
                    <div className="entry-grades" data-single={entry.grades.length === 1}>
                      {entry.grades.map((item) => (
                        <span className="grade-chip" key={item.id}
                          style={{ ...emotionStyle(item.color), '--level': `${item.value * 10}%` } as CSSProperties}>
                          <EmotionIcon emotion={item} />
                          <span className="grade-chip-name">{emotionLabel(item, language)}</span>
                          {item.value > 0 && <strong className="grade-chip-value">{item.value}/10</strong>}
                          {item.value > 0 && <span className="grade-chip-bar" aria-hidden />}
                        </span>
                      ))}
                    </div>
                    {entry.note && <EntryNote note={entry.note} language={language} />}
                  </li>
                )
              })}
            </ol>
          ) : (
            <Empty key={day} className="day-empty">
              <EmptyHeader>
                <EmptyMedia variant="icon"><NotebookPen /></EmptyMedia>
                <EmptyTitle>{t.noCheckIns}</EmptyTitle>
              </EmptyHeader>
            </Empty>
          )}
        </Card>
      ))}
      <AlertDialog open={deleteTarget !== null} onOpenChange={(open) => { if (!open && !deleting) setDeleteTarget(null) }}>
        <AlertDialogContent onCloseAutoFocus={(event) => {
          event.preventDefault()
          if (deleteTrigger.current?.isConnected) deleteTrigger.current.focus()
          else dayHeading.current?.focus()
        }}>
          <AlertDialogHeader>
            <AlertDialogMedia><Trash2 aria-hidden /></AlertDialogMedia>
            <AlertDialogTitle>{t.deleteTitle}</AlertDialogTitle>
            <AlertDialogDescription>{t.deleteDescription}</AlertDialogDescription>
          </AlertDialogHeader>
          {deleteError && <p role="alert" className="text-center text-sm text-destructive">{t.deleteError}</p>}
          <AlertDialogFooter>
            <AlertDialogCancel variant="secondary" disabled={deleting}>{t.cancel}</AlertDialogCancel>
            <Button variant="destructive" className="bg-destructive text-white hover:bg-destructive/90 dark:bg-destructive dark:hover:bg-destructive/90" disabled={deleting} onClick={() => void confirmDelete()}>
              {deleting ? t.deleting : t.deleteConfirm}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
})
