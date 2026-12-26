import { memo, useMemo, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import { BarChart3, Grid3X3 } from 'lucide-react'
import { ScrollHint } from '@/components/scroll-hint'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Label } from '@/components/ui/label'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { coreEmotions, complexEmotions, emotionStyle, neutralEmotion } from '@/lib/emotions'
import type { Emotion } from '@/lib/emotions'
import { emotionLabel, getMessages, localeOf } from '@/lib/i18n'
import type { Language } from '@/lib/i18n'
import { cachedDateFormatter, dateKey, parseDay, periods, shiftDays, trend, yearDays } from '@/lib/journal'
import type { Entry, Grade, Period, Settings } from '@/lib/journal'

const Y_TICKS = [0, 2, 4, 6, 8, 10] as const

const TrendBarChart = memo(function TrendBarChart({
  data,
  period,
  color,
  seriesLabel,
  locale,
  dateLabel,
}: {
  data: { day: string; label: string; value: number | null }[]
  period: Period
  color: string
  seriesLabel: string
  locale: string
  dateLabel: Intl.DateTimeFormat
}) {
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null)
  const count = data.length
  const vbWidth = 600
  const vbHeight = 200
  const padLeft = 28
  const padRight = 8
  const padTop = 10
  const padBottom = 26
  const plotW = vbWidth - padLeft - padRight
  const plotH = vbHeight - padTop - padBottom
  const slotW = count > 0 ? plotW / count : plotW
  const barW = Math.min(44, Math.max(4, slotW * 0.62))

  const active = hoveredIndex !== null ? data[hoveredIndex] : null
  const tooltipLeftPct = hoveredIndex !== null && count > 0
    ? Math.max(14, Math.min(86, ((padLeft + (hoveredIndex + 0.5) * slotW) / vbWidth) * 100))
    : 50

  const tooltipHeader = active
    ? active.day.length === 7
      ? cachedDateFormatter(locale, 'month-year', { month: 'long', year: 'numeric' }).format(parseDay(`${active.day}-01`))
      : dateLabel.format(parseDay(active.day))
    : ''

  return (
    <div
      className="mood-chart mood-chart-wrap"
      onPointerLeave={() => setHoveredIndex(null)}
    >
      <svg
        className="mood-chart-svg"
        viewBox={`0 0 ${vbWidth} ${vbHeight}`}
        preserveAspectRatio="xMidYMid meet"
        role="img"
        aria-label={seriesLabel}
      >
        {Y_TICKS.map((tick) => {
          const y = padTop + plotH - (tick / 10) * plotH
          return (
            <g key={tick}>
              <line x1={padLeft} y1={y} x2={vbWidth - padRight} y2={y} className="mood-chart-grid" />
              <text x={padLeft - 8} y={y + 3.5} textAnchor="end" className="mood-chart-tick">{tick}</text>
            </g>
          )
        })}
        {data.map((point, index) => {
          const slotX = padLeft + index * slotW
          const centerX = slotX + slotW / 2
          const showTick = period !== 'month' || index === 0 || index === count - 1 || index % 5 === 0
          const hasValue = point.value !== null
          const barH = hasValue ? Math.max(2, (point.value! / 10) * plotH) : 0
          const barY = padTop + plotH - barH
          const r = Math.min(5, barW / 2, barH)
          const isHovered = hoveredIndex === index

          return (
            <g key={point.day}>
              {isHovered && (
                <rect
                  x={slotX + slotW * 0.08}
                  y={padTop}
                  width={slotW * 0.84}
                  height={plotH}
                  rx={4}
                  className="mood-chart-cursor"
                />
              )}
              {hasValue && (
                <path
                  className="mood-chart-bar"
                  fill={color}
                  d={`M${centerX - barW / 2},${barY + barH}V${barY + r}Q${centerX - barW / 2},${barY} ${centerX - barW / 2 + r},${barY}H${centerX + barW / 2 - r}Q${centerX + barW / 2},${barY} ${centerX + barW / 2},${barY + r}V${barY + barH}Z`}
                />
              )}
              {showTick && (
                <text x={centerX} y={vbHeight - 6} textAnchor="middle" className="mood-chart-tick">
                  {point.label}
                </text>
              )}
              <rect
                x={slotX}
                y={padTop}
                width={slotW}
                height={plotH + padBottom}
                className="mood-chart-hit"
                tabIndex={hasValue ? 0 : -1}
                aria-label={hasValue ? `${point.label}: ${point.value}/10` : point.label}
                onPointerEnter={() => setHoveredIndex(index)}
                onFocus={() => setHoveredIndex(index)}
                onBlur={() => setHoveredIndex((cur) => (cur === index ? null : cur))}
              />
            </g>
          )
        })}
      </svg>
      {active && active.value !== null && (
        <div className="mood-chart-tooltip" style={{ left: `${tooltipLeftPct}%` }}>
          <div className="mood-chart-tooltip-label">{tooltipHeader}</div>
          <div className="mood-chart-tooltip-row">
            <span className="mood-chart-tooltip-dot" style={{ backgroundColor: color }} />
            <span>{seriesLabel}</span>
            <span className="mood-chart-tooltip-val">{active.value}</span>
          </div>
        </div>
      )}
    </div>
  )
})

type MosaicCell = {
  key: string
  date: Date
  formattedDate: string
  day: number
  week: number
  strongest: Grade | undefined
}

const MosaicSection = memo(function MosaicSection({
  days,
  years,
  emotionId,
  chartColor,
  weekStartsOn,
  today,
  todayKey,
  language,
  locale,
  dateLabel,
  monthLabel,
  onDay,
}: {
  days: Map<string, Entry[]>
  years: number[]
  emotionId: string
  chartColor: string
  weekStartsOn: Settings['weekStartsOn']
  today: Date
  todayKey: string
  language: Language
  locale: string
  dateLabel: Intl.DateTimeFormat
  monthLabel: Intl.DateTimeFormat
  onDay: (date: Date) => void
}) {
  const t = getMessages(language).insights
  const scrollDownLabel = getMessages(language).status.scrollDown
  const it = language === 'it'
  const [year, setYear] = useState(today.getFullYear())
  const [whole, setWhole] = useState(() => innerWidth > 720)
  const [month, setMonth] = useState(today.getMonth())
  const [inspectedState, setInspectedState] = useState<{ emotionId: string; key: string }>({ emotionId, key: '' })
  const inspected = inspectedState.emotionId === emotionId ? inspectedState.key : ''
  const setInspected = (key: string) => setInspectedState({ emotionId, key })
  const mosaicScrollRef = useRef<HTMLDivElement>(null)

  // Expensive 365× Intl.DateTimeFormat.format() only runs when [year, locale, weekStartsOn] change — NEVER on emotion filter!
  const baseCells = useMemo(() => {
    const dates = yearDays(year)
    const offset = (dates[0].getDay() - weekStartsOn + 7) % 7
    const out = new Array<{ key: string; date: Date; formattedDate: string; day: number; week: number }>(dates.length)
    for (let index = 0; index < dates.length; index += 1) {
      const date = dates[index]
      const dayIndex = index + offset
      out[index] = {
        key: dateKey(date),
        date,
        formattedDate: dateLabel.format(date),
        day: dayIndex % 7,
        week: Math.floor(dayIndex / 7),
      }
    }
    return out
  }, [dateLabel, weekStartsOn, year])

  const cells: MosaicCell[] = useMemo(() => {
    const out = new Array<MosaicCell>(baseCells.length)
    for (let i = 0; i < baseCells.length; i += 1) {
      const base = baseCells[i]
      let strongest: Grade | undefined
      const dayEntries = days.get(base.key)
      if (dayEntries) {
        for (let e = 0; e < dayEntries.length; e += 1) {
          const grades = dayEntries[e].grades
          for (let g = 0; g < grades.length; g += 1) {
            const item = grades[g]
            if ((!emotionId || item.id === emotionId) && (!strongest || item.value > strongest.value)) {
              strongest = item
            }
          }
        }
      }
      out[i] = { ...base, strongest }
    }
    return out
  }, [baseCells, days, emotionId])

  const monthStarts = useMemo(
    () => (whole ? cells.filter(({ date }) => date.getDate() === 1) : []),
    [cells, whole],
  )

  const visibleCells = useMemo(
    () => (whole ? cells : cells.filter((c) => c.date.getMonth() === month)),
    [cells, month, whole],
  )

  const monthOptions = useMemo(() => {
    const fmt = cachedDateFormatter(locale, 'month-long', { month: 'long' })
    return Array.from({ length: 12 }, (_, i) => fmt.format(new Date(2024, i, 1)))
  }, [locale])

  const checked = inspected ? cells.find(({ key }) => key === inspected) : undefined
  const checkLabel = checked?.strongest && `${checked.formattedDate} · ${emotionLabel(checked.strongest, language)} ${checked.strongest.value}/10`

  return (
    <Card className="panel insight-panel" style={emotionStyle(chartColor)}>
      <div className="insight-panel-head">
        <div>
          <p className="panel-kicker"><Grid3X3 /> {t.moodMosaic}</p>
          <h2>{whole ? t.yearInColor : monthLabel.format(new Date(year, month, 1)) + ' ' + year}</h2>
        </div>
        <NativeSelect aria-label={t.mosaicYearAria} value={year} onChange={(event) => { setYear(Number(event.target.value)); setInspected('') }}>
          {years.map((value) => <NativeSelectOption key={value}>{value}</NativeSelectOption>)}
        </NativeSelect>
      </div>
      <div className="map-tools">
        {!whole && (
          <NativeSelect aria-label={it ? 'Mese' : 'Month'} value={month} onChange={(e) => { setMonth(+e.target.value); setInspected('') }}>
            {monthOptions.map((label, i) => <NativeSelectOption key={i} value={i}>{label}</NativeSelectOption>)}
          </NativeSelect>
        )}
        <Button variant="outline" onClick={() => { setWhole(!whole); setInspected('') }}>
          {whole ? (it ? 'Mostra mese' : 'Show month') : (it ? 'Mostra anno' : 'Show year')}
        </Button>
      </div>
      <div className="scroll-hint-wrap">
        <div ref={mosaicScrollRef} className={'mosaic-scroll ' + (whole ? '' : 'month-map')} role="region" tabIndex={0} aria-label={t.mosaicRegionAria(year)}>
          <div className="mosaic-layout">
            {whole && monthStarts.map(({ key, week, date }) => (
              <span aria-hidden className="mosaic-month" key={key} style={{ '--week': week } as CSSProperties}>
                {monthLabel.format(date)}
              </span>
            ))}
            {visibleCells.map(({ key, formattedDate, day, week, strongest, date }) => {
              if (!whole) {
                const background = strongest
                  ? `color-mix(in srgb, ${strongest.color} ${20 + strongest.value * 5}%, var(--card))`
                  : undefined
                return (
                  <button
                    key={key}
                    type="button"
                    className="month-day"
                    style={{ gridColumn: day + 1, background }}
                    disabled={key > todayKey}
                    aria-label={formattedDate + (strongest ? ' ' + emotionLabel(strongest, language) : '')}
                    onClick={() => onDay(date)}
                  >
                    {date.getDate()}
                  </button>
                )
              }
              const slot = { '--day': day, '--week': week } as CSSProperties
              if (!strongest) return <span aria-hidden className="mosaic-tile" key={key} style={slot} title={formattedDate} />
              const label = `${formattedDate}: ${emotionLabel(strongest, language)} ${strongest.value}/10`
              return (
                <button
                  key={key}
                  type="button"
                  className="mosaic-tile mosaic-filled"
                  aria-label={label}
                  aria-pressed={inspected === key}
                  title={label}
                  onClick={() => setInspected(key)}
                  style={{ ...slot, backgroundColor: `color-mix(in srgb, ${strongest.color} ${20 + 8 * strongest.value}%, var(--muted))` }}
                />
              )
            })}
          </div>
        </div>
        <ScrollHint targetRef={mosaicScrollRef} watchKey={`${year}-${whole}`} label={scrollDownLabel} />
      </div>
      <div className="mosaic-footer">
        <p aria-live="polite">
          {checkLabel || t.mosaicHint}{' '}
          {checked && <Button variant="link" onClick={() => onDay(checked.date)}>{it ? 'Apri giorno' : 'Open day'}</Button>}
        </p>
        <span className="mosaic-legend">{t.low} <i /><i /><i /><i /> {t.high}</span>
      </div>
    </Card>
  )
})

const Insights = memo(function Insights({
  entries,
  emotions,
  days,
  weekStartsOn,
  today,
  todayKey,
  language,
  onDay,
}: {
  entries: Entry[]
  emotions: Emotion[]
  days: Map<string, Entry[]>
  weekStartsOn: Settings['weekStartsOn']
  today: Date
  todayKey: string
  language: Language
  onDay: (date: Date) => void
}) {
  const t = getMessages(language).insights
  const locale = localeOf(language)
  const dateLabel = useMemo(() => cachedDateFormatter(locale, 'insight-date', { month: 'short', day: 'numeric', year: 'numeric' }), [locale])
  const monthLabel = useMemo(() => cachedDateFormatter(locale, 'month-short', { month: 'short' }), [locale])
  const [period, setPeriod] = useState<Period>('week')
  const [emotionId, setEmotionId] = useState('')

  const catalog = useMemo(() => {
    const byId = new Map<string, Emotion>(
      [...coreEmotions, ...complexEmotions, neutralEmotion, ...emotions].map((emotion) => [emotion.id, emotion]),
    )
    for (let i = 0; i < entries.length; i += 1) {
      const grades = entries[i].grades
      for (let j = 0; j < grades.length; j += 1) byId.set(grades[j].id, grades[j])
    }
    return byId
  }, [emotions, entries])

  const catalogValues = useMemo(() => Array.from(catalog.values()), [catalog])
  const selected = catalog.get(emotionId)
  const it = language === 'it'

  const { recentCount, top } = useMemo(() => {
    const start = dateKey(shiftDays(today, -6))
    const counts = new Map<string, number>()
    let count = 0
    for (let i = 0; i < entries.length; i += 1) {
      const entry = entries[i]
      if (entry.day < start || entry.day > todayKey) continue
      count += 1
      for (let j = 0; j < entry.grades.length; j += 1) {
        const id = entry.grades[j].id
        counts.set(id, (counts.get(id) ?? 0) + 1)
      }
    }
    const sorted = Array.from(counts.entries()).sort((a, b) => b[1] - a[1]).slice(0, 3)
    return { recentCount: count, top: sorted }
  }, [entries, today, todayKey])

  const progression = useMemo(
    () => trend(entries, period, emotionId, today, weekStartsOn, locale),
    [entries, period, emotionId, today, weekStartsOn, locale],
  )
  const hasTrendValues = useMemo(() => progression.some(({ value }) => value !== null), [progression])

  const years = useMemo(() => {
    const set = new Set<number>([today.getFullYear()])
    for (let i = 0; i < entries.length; i += 1) {
      const d = entries[i].day
      const y = (d.charCodeAt(0) - 48) * 1000 + (d.charCodeAt(1) - 48) * 100 + (d.charCodeAt(2) - 48) * 10 + (d.charCodeAt(3) - 48)
      if (y > 0) set.add(y)
    }
    return Array.from(set).sort((a, b) => b - a)
  }, [entries, today])

  const chartColor = selected?.color ?? 'var(--primary)'

  return (
    <>
      <div className="page-heading insights-heading">
        <h1>{t.title}</h1>
        <div className="emotion-filter-bar" style={emotionStyle(chartColor)}>
          <Label htmlFor="emotion-filter" className="emotion-filter-label">
            <span className="emotion-filter-dot" aria-hidden />
            {t.emotion}
          </Label>
          <NativeSelect id="emotion-filter" className="emotion-filter-select" value={emotionId} onChange={(event) => setEmotionId(event.target.value)}>
            <NativeSelectOption value="">{t.allEmotions}</NativeSelectOption>
            {catalogValues.map((emotion) => (
              <NativeSelectOption key={emotion.id} value={emotion.id}>{emotionLabel(emotion, language)}</NativeSelectOption>
            ))}
          </NativeSelect>
        </div>
      </div>
      <section className="summary">
        <strong>{it ? 'Ultimi 7 giorni' : 'Last 7 days'} · {recentCount} {it ? 'voci' : 'entries'}</strong>
        {top.map(([id, n]) => {
          const em = catalog.get(id)!
          return (
            <button key={id} onClick={() => setEmotionId(emotionId === id ? '' : id)} aria-pressed={emotionId === id} style={emotionStyle(em.color)}>
              {emotionLabel(em, language)} <b>×{n}</b>
            </button>
          )
        })}
        {!recentCount && <a href="#journal">{it ? 'Aggiungi una voce' : 'Log a mood'}</a>}
      </section>
      <Card className="panel insight-panel">
        <div className="insight-panel-head">
          <div>
            <p className="panel-kicker"><BarChart3 /> {t.trends}</p>
            <h2>{selected ? emotionLabel(selected, language) + ' · ' : ''}{t.averageIntensity}</h2>
            <small>{it ? 'Ogni voce ha lo stesso peso.' : 'Each entry has equal weight.'}</small>
          </div>
          <div role="group" aria-label={t.timeRangeAria} className="period-control">
            {periods.map(({ id }) => (
              <Button key={id} variant="ghost" aria-pressed={period === id} onClick={() => setPeriod(id)}>{t.periods[id]}</Button>
            ))}
          </div>
        </div>
        {hasTrendValues ? (
          <TrendBarChart
            data={progression}
            period={period}
            color={chartColor}
            seriesLabel={t.averageIntensity}
            locale={locale}
            dateLabel={dateLabel}
          />
        ) : <p className="insight-empty">{t.noGrades}</p>}
      </Card>
      <MosaicSection
        days={days}
        years={years}
        emotionId={emotionId}
        chartColor={chartColor}
        weekStartsOn={weekStartsOn}
        today={today}
        todayKey={todayKey}
        language={language}
        locale={locale}
        dateLabel={dateLabel}
        monthLabel={monthLabel}
        onDay={onDay}
      />
    </>
  )
})

export default Insights
