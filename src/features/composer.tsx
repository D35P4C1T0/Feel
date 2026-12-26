import { memo, useCallback, useMemo, useRef, useState } from 'react'
import type { FormEvent, KeyboardEvent, PointerEvent, Ref } from 'react'
import { ArrowLeft, CalendarDays, Check, Clock3, NotebookPen, Plus, Search, X } from 'lucide-react'
import { EmotionIcon } from '@/components/emotion-icon'
import { ScrollHint } from '@/components/scroll-hint'
import { Button } from '@/components/ui/button'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { Drawer, DrawerClose, DrawerContent, DrawerDescription, DrawerHeader, DrawerTitle } from '@/components/ui/drawer'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'
import { coreEmotions, complexEmotions, constellationEmotions, emotionStyle, emotionValue, entryModes, neutralEmotion, wheelEmotions } from '@/lib/emotions'
import type { Emotion } from '@/lib/emotions'
import { emotionLabel, getMessages } from '@/lib/i18n'
import type { Language } from '@/lib/i18n'
import { constellationGrades, createId, dateKey, grade, localTime, noteLimit, validGrades, wheelGrades } from '@/lib/journal'
import type { Entry, Grade } from '@/lib/journal'

type Mode = typeof entryModes[number]['id']
type Point = NonNullable<Entry['point']>
type ConstellationState = { values: Record<string, number>; order: string[]; neutral: boolean }
type ComplexSelection = Grade & { saveForFuture?: boolean }

const center: Point = { x: 0, y: 0 }
const emptyConstellation: ConstellationState = { values: {}, order: [], neutral: false }
const maxOrbs = 3
const wheelCx = 180
const wheelCy = 114
const wheelRadius = 80
const constellationRadius = 76

// Precomputed spoke geometry (zero Math.cos/Math.sin per frame!)
const circumplexSpokes = wheelEmotions.map((emotion, index) => {
  const rad = ((-30 + index * 60) * Math.PI) / 180
  const cos = Math.cos(rad)
  const sin = Math.sin(rad)
  const ax = wheelCx + cos * wheelRadius
  const ay = wheelCy + sin * wheelRadius
  const isVertical = Math.abs(cos) < 0.2
  const lx = wheelCx + cos * (wheelRadius + 16)
  const ly = isVertical
    ? wheelCy + sin * (wheelRadius + 16) + (sin > 0 ? 4 : -1)
    : wheelCy + sin * (wheelRadius + 14) + 4
  const anchor: 'middle' | 'start' | 'end' = isVertical ? 'middle' : cos > 0 ? 'start' : 'end'
  return { emotion, rad, cos, sin, ax, ay, lx, ly, anchor }
})

const constellationSpokes = constellationEmotions.map((emotion, index) => {
  const rad = ((-90 + index * 30) * Math.PI) / 180
  const cos = Math.cos(rad)
  const sin = Math.sin(rad)
  const ax = wheelCx + cos * constellationRadius
  const ay = wheelCy + sin * constellationRadius
  const isVertical = Math.abs(cos) < 0.15
  const lx = wheelCx + cos * (constellationRadius + 15)
  const ly = isVertical
    ? wheelCy + sin * (constellationRadius + 15) + (sin > 0 ? 5 : -2)
    : wheelCy + sin * (constellationRadius + 14) + 3.5
  const anchor: 'middle' | 'start' | 'end' = isVertical ? 'middle' : cos > 0 ? 'start' : 'end'
  return { emotion, rad, cos, sin, ax, ay, lx, ly, anchor }
})
const constellationSpokeById = new Map(constellationSpokes.map((s) => [s.emotion.id, s]))

// Pre-parsed RGB cache for zero-allocation color blending during 120Hz drags
const rgbCache = new Map<string, [number, number, number]>()
function parseHexRgb(color: string): [number, number, number] {
  let rgb = rgbCache.get(color)
  if (!rgb) {
    const start = color.charCodeAt(0) === 35 ? 1 : 0
    const n = parseInt(color.slice(start, start + 6), 16)
    rgb = [(n >> 16) & 255, (n >> 8) & 255, n & 255]
    if (rgbCache.size < 128) rgbCache.set(color, rgb)
  }
  return rgb
}

function blendHexColors(grades: Grade[]) {
  if (!grades.length || grades[0].id === 'neutral') return neutralEmotion.color
  if (grades.length === 1) return grades[0].color
  let r = 0, g = 0, b = 0, total = 0
  for (let i = 0; i < grades.length; i += 1) {
    const item = grades[i]
    const w = item.value || 1
    const [cr, cg, cb] = parseHexRgb(item.color)
    r += cr * w
    g += cg * w
    b += cb * w
    total += w
  }
  return `rgb(${Math.round(r / total)} ${Math.round(g / total)} ${Math.round(b / total)})`
}

function mapClientToSvg(clientX: number, clientY: number, invCtm: DOMMatrix) {
  return {
    x: invCtm.a * clientX + invCtm.c * clientY + invCtm.e,
    y: invCtm.b * clientX + invCtm.d * clientY + invCtm.f,
  }
}

function formatGradeReadout(grades: Grade[], language: Language) {
  let out = ''
  for (let i = 0; i < grades.length; i += 1) {
    const item = grades[i]
    const seg = item.id === 'neutral' ? emotionLabel(item, language) : `${emotionLabel(item, language)}\u00a0${item.value}/10`
    out = i === 0 ? seg : `${out} · ${seg}`
  }
  return out
}

const WheelPicker = memo(function WheelPicker({ point, onPoint, language }: {
  point: Point | null
  onPoint: (point: Point) => void
  language: Language
}) {
  const t = getMessages(language).composer
  const svgRef = useRef<SVGSVGElement>(null)
  const dragging = useRef(false)
  const invCtmRef = useRef<DOMMatrix | null>(null)
  const livePointRef = useRef<Point | null>(point)
  const prevReadoutRef = useRef('')
  const prevColorRef = useRef('')

  // Direct SVG/DOM refs for zero-React-re-render 120Hz pointermove updates!
  const glowCircleRef = useRef<SVGCircleElement>(null)
  const glowStop0Ref = useRef<SVGStopElement>(null)
  const glowStop1Ref = useRef<SVGStopElement>(null)
  const vectorLineRef = useRef<SVGLineElement>(null)
  const centerDotRef = useRef<SVGCircleElement>(null)
  const knobRef = useRef<SVGCircleElement>(null)
  const readoutRef = useRef<HTMLParagraphElement>(null)
  const resultWrapRef = useRef<HTMLDivElement>(null)
  const spokeLineRefs = useRef<(SVGLineElement | null)[]>([])
  const spokeDotRefs = useRef<(SVGCircleElement | null)[]>([])
  const spokeTextRefs = useRef<(SVGTextElement | null)[]>([])

  const { x, y } = point ?? center
  const grades = useMemo(() => (point ? wheelGrades(point) : []), [point])
  const activeColor = blendHexColors(grades)
  const activeIds = useMemo(() => new Set(grades.map((item) => item.id)), [grades])
  const px = wheelCx + x * wheelRadius
  const py = wheelCy + y * wheelRadius

  function paintLivePoint(next: Point) {
    livePointRef.current = next
    const nx = wheelCx + next.x * wheelRadius
    const ny = wheelCy + next.y * wheelRadius
    const nextGrades = wheelGrades(next)
    const nextColor = blendHexColors(nextGrades)
    const isNeutral = nextGrades[0]?.id === 'neutral'

    if (glowCircleRef.current) {
      glowCircleRef.current.setAttribute('transform', `translate(${nx - wheelCx} ${ny - wheelCy})`)
    }
    if (nextColor !== prevColorRef.current) {
      prevColorRef.current = nextColor
      if (glowStop0Ref.current) {
        glowStop0Ref.current.setAttribute('stop-color', nextColor)
        glowStop0Ref.current.setAttribute('stop-opacity', '0.36')
      }
      if (glowStop1Ref.current) {
        glowStop1Ref.current.setAttribute('stop-color', nextColor)
      }
      if (vectorLineRef.current) vectorLineRef.current.setAttribute('stroke', nextColor)
      if (knobRef.current) {
        knobRef.current.setAttribute('fill', 'var(--card)')
        knobRef.current.setAttribute('stroke', nextColor)
      }
    }
    if (vectorLineRef.current) {
      vectorLineRef.current.setAttribute('x2', String(nx))
      vectorLineRef.current.setAttribute('y2', String(ny))
      vectorLineRef.current.setAttribute('visibility', 'visible')
    }
    if (knobRef.current) {
      knobRef.current.setAttribute('cx', String(nx))
      knobRef.current.setAttribute('cy', String(ny))
    }
    const nextReadout = formatGradeReadout(nextGrades, language)
    if (nextReadout !== prevReadoutRef.current) {
      prevReadoutRef.current = nextReadout
      if (centerDotRef.current) {
        centerDotRef.current.setAttribute('data-neutral', String(isNeutral))
      }
      for (let i = 0; i < circumplexSpokes.length; i += 1) {
        const id = circumplexSpokes[i].emotion.id
        const active = (nextGrades[0]?.id === id) || (nextGrades[1]?.id === id)
        const line = spokeLineRefs.current[i]
        if (line) {
          line.setAttribute('stroke-opacity', active ? '0.6' : '0.22')
          line.setAttribute('stroke-width', active ? '1.8' : '1')
        }
        const dot = spokeDotRefs.current[i]
        if (dot) {
          dot.setAttribute('r', active ? '5' : '3.5')
          dot.setAttribute('fill-opacity', active ? '1' : '0.65')
        }
        const txt = spokeTextRefs.current[i]
        if (txt) {
          txt.setAttribute('data-active', String(active))
        }
      }
      if (readoutRef.current) readoutRef.current.textContent = nextReadout
      if (resultWrapRef.current) resultWrapRef.current.setAttribute('data-neutral', String(isNeutral))
    }
  }

  function pointFromEvent(event: PointerEvent<SVGSVGElement>): Point {
    let inv = invCtmRef.current
    if (!inv) {
      const ctm = event.currentTarget.getScreenCTM()
      if (!ctm) return center
      inv = ctm.inverse()
      invCtmRef.current = inv
    }
    const { x: sx, y: sy } = mapClientToSvg(event.clientX, event.clientY, inv)
    let dx = (sx - wheelCx) / wheelRadius
    let dy = (sy - wheelCy) / wheelRadius
    const lenSq = dx * dx + dy * dy
    if (lenSq > 1) {
      const len = Math.sqrt(lenSq)
      dx /= len
      dy /= len
    }
    return { x: dx, y: dy }
  }

  function handleKeyDown(event: KeyboardEvent<SVGSVGElement>) {
    const step = event.shiftKey ? 0.2 : 0.1
    let dx = 0
    let dy = 0
    if (event.key === 'ArrowLeft') dx = -step
    else if (event.key === 'ArrowRight') dx = step
    else if (event.key === 'ArrowUp') dy = -step
    else if (event.key === 'ArrowDown') dy = step
    else if (event.key === 'Home' || event.key === '0') {
      event.preventDefault()
      onPoint(center)
      return
    } else return
    event.preventDefault()
    let nx = x + dx
    let ny = y + dy
    const lenSq = nx * nx + ny * ny
    if (lenSq > 1) {
      const len = Math.sqrt(lenSq)
      nx /= len
      ny /= len
    }
    onPoint({ x: nx, y: ny })
  }

  return (
    <div className="picker-stack">
      <div className="mood-constellation" data-vaul-no-drag="">
        <svg
          ref={svgRef}
          viewBox="0 0 360 228"
          tabIndex={0}
          role="application"
          aria-label={t.wheelAria}
          className="wheel-svg"
          onPointerDown={(event) => {
            dragging.current = true
            const ctm = event.currentTarget.getScreenCTM()
            invCtmRef.current = ctm ? ctm.inverse() : null
            svgRef.current?.setPointerCapture(event.pointerId)
            const next = pointFromEvent(event)
            livePointRef.current = next
            onPoint(next)
          }}
          onPointerMove={(event) => {
            if (!dragging.current) return
            paintLivePoint(pointFromEvent(event))
          }}
          onPointerUp={() => {
            if (!dragging.current) return
            dragging.current = false
            invCtmRef.current = null
            if (livePointRef.current) onPoint(livePointRef.current)
          }}
          onPointerCancel={() => {
            dragging.current = false
            invCtmRef.current = null
            if (livePointRef.current) onPoint(livePointRef.current)
          }}
          onKeyDown={handleKeyDown}
        >
          <defs>
            <clipPath id="wheel-clip">
              <circle cx={wheelCx} cy={wheelCy} r={wheelRadius} />
            </clipPath>
            <radialGradient id="wheel-glow" cx="50%" cy="50%" r="50%">
              <stop ref={glowStop0Ref} offset="0%" stopColor={activeColor} stopOpacity={point ? 0.36 : 0.08} />
              <stop ref={glowStop1Ref} offset="100%" stopColor={activeColor} stopOpacity="0" />
            </radialGradient>
          </defs>
          <g clipPath="url(#wheel-clip)">
            <circle
              ref={glowCircleRef}
              cx={wheelCx}
              cy={wheelCy}
              r={wheelRadius * 1.45}
              fill="url(#wheel-glow)"
              transform={`translate(${px - wheelCx} ${py - wheelCy})`}
            />
          </g>
          <circle cx={wheelCx} cy={wheelCy} r={wheelRadius} className="constellation-ring" />
          <circle cx={wheelCx} cy={wheelCy} r={wheelRadius * 0.66} className="constellation-ring constellation-ring-inner" />
          <circle cx={wheelCx} cy={wheelCy} r={wheelRadius * 0.33} className="constellation-ring constellation-ring-inner" />

          {circumplexSpokes.map(({ emotion, ax, ay, lx, ly, anchor }, i) => {
            const isActive = activeIds.has(emotion.id)
            return (
              <g key={emotion.id}>
                <line
                  ref={(el) => { spokeLineRefs.current[i] = el }}
                  x1={wheelCx}
                  y1={wheelCy}
                  x2={ax}
                  y2={ay}
                  stroke={emotion.color}
                  strokeOpacity={isActive ? 0.6 : 0.22}
                  strokeWidth={isActive ? 1.8 : 1}
                />
                <circle
                  ref={(el) => { spokeDotRefs.current[i] = el }}
                  cx={ax}
                  cy={ay}
                  r={isActive ? 5 : 3.5}
                  fill={emotion.color}
                  fillOpacity={isActive ? 1 : 0.65}
                />
                <text
                  ref={(el) => { spokeTextRefs.current[i] = el }}
                  x={lx}
                  y={ly}
                  textAnchor={anchor}
                  className="constellation-label"
                  data-active={isActive}
                >
                  {emotionLabel(emotion, language)}
                </text>
              </g>
            )
          })}

          <line
            ref={vectorLineRef}
            x1={wheelCx}
            y1={wheelCy}
            x2={px}
            y2={py}
            stroke={activeColor}
            strokeWidth={2}
            strokeOpacity={0.75}
            visibility={point ? 'visible' : 'hidden'}
          />
          <circle
            ref={centerDotRef}
            cx={wheelCx}
            cy={wheelCy}
            r={3.2}
            className="constellation-center"
            data-neutral={Boolean(point && grades[0]?.id === 'neutral')}
          />
          <circle
            ref={knobRef}
            cx={px}
            cy={py}
            r={8.5}
            fill={point ? 'var(--card)' : 'transparent'}
            stroke={point ? activeColor : 'var(--muted-foreground)'}
            strokeWidth={2.5}
          />
        </svg>
      </div>
      <div ref={resultWrapRef} className="compass-result" data-neutral={!point || grades[0]?.id === 'neutral'}>
        <p ref={readoutRef} aria-live="polite">
          {point ? formatGradeReadout(grades, language) : t.wheelHint}
        </p>
        <Button type="button" variant="ghost" onClick={() => onPoint(center)}>{t.center}</Button>
      </div>
    </div>
  )
})

function setOrbValue(state: ConstellationState, id: string, value: number): ConstellationState {
  if (value <= 0) {
    if (!(id in state.values) && !state.neutral) return state
    const values = { ...state.values }
    delete values[id]
    return { values, order: state.order.filter((item) => item !== id), neutral: false }
  }
  if (state.values[id] === value && !state.neutral) return state
  const nextOrder = state.order.includes(id) ? state.order : [...state.order, id]
  const values = { ...state.values, [id]: value }
  if (nextOrder.length > maxOrbs) {
    const removed = nextOrder.shift()
    if (removed) delete values[removed]
  }
  return { values, order: nextOrder, neutral: false }
}

const ConstellationPicker = memo(function ConstellationPicker({ state, onChange, language }: {
  state: ConstellationState
  onChange: (next: ConstellationState) => void
  language: Language
}) {
  const t = getMessages(language).composer
  const svgRef = useRef<SVGSVGElement>(null)
  const draggingId = useRef<string | null>(null)
  const invCtmRef = useRef<DOMMatrix | null>(null)
  const grades = useMemo(() => constellationGrades(state.values, state.neutral), [state.neutral, state.values])
  const blend = blendHexColors(grades)

  const orbs = useMemo(() => {
    const out: { emotion: Emotion; value: number; x: number; y: number }[] = []
    for (let i = 0; i < constellationSpokes.length; i += 1) {
      const { emotion, cos, sin } = constellationSpokes[i]
      const value = state.values[emotion.id]
      if (!value) continue
      const dist = (value / 10) * constellationRadius
      out.push({ emotion, value, x: wheelCx + cos * dist, y: wheelCy + sin * dist })
    }
    return out
  }, [state.values])

  function svgCoords(event: PointerEvent<SVGSVGElement>) {
    let inv = invCtmRef.current
    if (!inv) {
      const ctm = event.currentTarget.getScreenCTM()
      if (!ctm) return { x: wheelCx, y: wheelCy }
      inv = ctm.inverse()
      invCtmRef.current = inv
    }
    return mapClientToSvg(event.clientX, event.clientY, inv)
  }

  function projectToSpoke(id: string, x: number, y: number, allowRemove: boolean) {
    const spoke = constellationSpokeById.get(id)
    if (!spoke) return
    const proj = (x - wheelCx) * spoke.cos + (y - wheelCy) * spoke.sin
    if (allowRemove && proj < constellationRadius * 0.08) {
      const next = setOrbValue(state, id, 0)
      if (next !== state) onChange(next)
      return
    }
    const value = Math.max(1, Math.min(10, Math.round((proj / constellationRadius) * 10)))
    const next = setOrbValue(state, id, value)
    if (next !== state) onChange(next)
  }

  function handlePointerDown(event: PointerEvent<SVGSVGElement>) {
    const ctm = event.currentTarget.getScreenCTM()
    invCtmRef.current = ctm ? ctm.inverse() : null
    const target = event.target as Element
    const orbEl = target.closest<SVGElement>('[data-orb]')
    if (orbEl?.dataset.orb) {
      draggingId.current = orbEl.dataset.orb
      svgRef.current?.setPointerCapture(event.pointerId)
      return
    }
    const toggleEl = target.closest<SVGElement>('[data-toggle]')
    if (toggleEl?.dataset.toggle) {
      const id = toggleEl.dataset.toggle
      onChange(setOrbValue(state, id, state.values[id] ? 0 : 6))
      return
    }
    const { x, y } = svgCoords(event)
    const dx = x - wheelCx
    const dy = y - wheelCy
    const distSq = dx * dx + dy * dy
    if (distSq < 196) {
      onChange({ values: {}, order: [], neutral: true })
      return
    }
    const maxR = constellationRadius + 16
    if (distSq > maxR * maxR) return
    let nearest = constellationSpokes[0]
    let bestDot = -Infinity
    for (let i = 0; i < constellationSpokes.length; i += 1) {
      const spoke = constellationSpokes[i]
      const dot = dx * spoke.cos + dy * spoke.sin
      if (dot > bestDot) {
        bestDot = dot
        nearest = spoke
      }
    }
    draggingId.current = nearest.emotion.id
    svgRef.current?.setPointerCapture(event.pointerId)
    projectToSpoke(nearest.emotion.id, x, y, false)
  }

  function handlePointerMove(event: PointerEvent<SVGSVGElement>) {
    if (!draggingId.current) return
    const { x, y } = svgCoords(event)
    projectToSpoke(draggingId.current, x, y, true)
  }

  function handlePointerUp() {
    draggingId.current = null
    invCtmRef.current = null
  }

  function handleNodeKeyDown(event: KeyboardEvent<SVGGElement>, id: string) {
    const current = state.values[id] ?? 0
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      onChange(setOrbValue(state, id, current ? 0 : 6))
    } else if (event.key === 'ArrowUp' || event.key === 'ArrowRight') {
      event.preventDefault()
      onChange(setOrbValue(state, id, Math.min(10, current + 1)))
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowLeft') {
      event.preventDefault()
      onChange(setOrbValue(state, id, Math.max(0, current - 1)))
    } else if (event.key === 'Backspace' || event.key === 'Delete') {
      event.preventDefault()
      onChange(setOrbValue(state, id, 0))
    }
  }

  return (
    <div className="picker-stack">
      <div className="mood-constellation" data-vaul-no-drag="">
        <svg
          ref={svgRef}
          viewBox="0 0 360 228"
          role="group"
          aria-label={t.constellationAria}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
        >
          <defs>
            <radialGradient id="constellation-aura" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor={blend} stopOpacity={orbs.length ? 0.32 : 0.08} />
              <stop offset="100%" stopColor={blend} stopOpacity="0" />
            </radialGradient>
          </defs>
          <circle cx={wheelCx} cy={wheelCy} r={constellationRadius} fill="url(#constellation-aura)" />
          <circle cx={wheelCx} cy={wheelCy} r={constellationRadius} className="constellation-ring" />
          <circle cx={wheelCx} cy={wheelCy} r={constellationRadius * 0.5} className="constellation-ring constellation-ring-inner" />

          {orbs.length >= 2 && (
            <polygon
              points={orbs.map((orb) => `${orb.x},${orb.y}`).join(' ')}
              fill={blend}
              fillOpacity={0.18}
              stroke={blend}
              strokeWidth={1.6}
              strokeOpacity={0.7}
            />
          )}

          {constellationSpokes.map(({ emotion, ax, ay, lx, ly, anchor }) => {
            const val = state.values[emotion.id] ?? 0
            return (
              <g key={emotion.id}>
                <line
                  x1={wheelCx}
                  y1={wheelCy}
                  x2={ax}
                  y2={ay}
                  stroke={emotion.color}
                  strokeOpacity={val ? 0.6 : 0.18}
                  strokeWidth={val ? 1.8 : 1}
                />
                <g
                  className="constellation-node"
                  data-toggle={emotion.id}
                  data-active={val > 0}
                  tabIndex={0}
                  role="slider"
                  aria-label={emotionLabel(emotion, language)}
                  aria-valuemin={0}
                  aria-valuemax={10}
                  aria-valuenow={val}
                  aria-valuetext={t.constellationValue(emotionLabel(emotion, language), val)}
                  onKeyDown={(event) => handleNodeKeyDown(event, emotion.id)}
                >
                  <circle cx={ax} cy={ay} r={12} fill="transparent" />
                  <circle cx={ax} cy={ay} r={val ? 4.5 : 3.8} fill={val ? emotion.color : 'var(--card)'} stroke={emotion.color} strokeWidth={1.6} />
                  <text x={lx} y={ly} textAnchor={anchor} className="constellation-label constellation-label-dense">{emotionLabel(emotion, language)}</text>
                </g>
              </g>
            )
          })}

          <circle
            cx={wheelCx}
            cy={wheelCy}
            r={state.neutral ? 5.5 : 3.2}
            className="constellation-center"
            data-neutral={state.neutral}
          />

          {orbs.map(({ emotion, value, x, y }) => (
            <g key={emotion.id} className="constellation-orb" data-orb={emotion.id}>
              <circle cx={x} cy={y} r={18} fill="transparent" />
              <circle cx={x} cy={y} r={11} fill={emotion.color} stroke="var(--card)" strokeWidth={2.25} />
              <text x={x} y={y + 3.6} textAnchor="middle" className="constellation-orb-value">{value}</text>
            </g>
          ))}
        </svg>
      </div>
      <div className="compass-result" data-neutral={!grades.length || state.neutral}>
        <p aria-live="polite">
          {grades.length ? formatGradeReadout(grades, language) : t.constellationHint}
        </p>
        <Button type="button" variant="ghost" onClick={() => onChange({ values: {}, order: [], neutral: true })}>{t.neutral}</Button>
      </div>
    </div>
  )
})

const EmotionChoices = memo(function EmotionChoices({ options, selectedValues, onSelect, language }: {
  options: Emotion[]
  selectedValues: Map<string, number>
  onSelect: (emotion: Emotion) => void
  language: Language
}) {
  return (
    <div className="emotion-choices">
      {options.map((emotion) => {
        const value = selectedValues.get(emotion.id)
        const isSelected = value !== undefined
        return (
          <Button key={emotion.id} type="button" variant="outline" className="emotion-choice"
            style={emotionStyle(emotion.color)}
            aria-pressed={isSelected} onClick={() => onSelect(emotion)}>
            <EmotionIcon emotion={emotion} />
            <span className="emotion-choice-name">{emotionLabel(emotion, language)}</span>
            {value ? <strong className="emotion-choice-value">{value}</strong> : null}
          </Button>
        )
      })}
    </div>
  )
})

const Intensity = memo(function Intensity({ emotion, value, onValue, fieldsetRef, language, compact = false }: {
  emotion: Emotion
  value?: number
  onValue: (value: number, fromKeyboard: boolean) => void
  fieldsetRef?: Ref<HTMLFieldSetElement>
  language: Language
  compact?: boolean
}) {
  const t = getMessages(language).composer
  return (
    <fieldset ref={fieldsetRef} tabIndex={fieldsetRef ? -1 : undefined} className={`intensity${compact ? ' intensity-compact' : ''}`} style={emotionStyle(emotion.color)}>
      <div className="intensity-head">
        <legend>{t.intensityLegend(emotionLabel(emotion, language))}</legend>
        <span className="intensity-scale" aria-hidden>{t.subtle} → {t.intense}</span>
      </div>
      <div className="intensity-values">
        {Array.from({ length: 10 }, (_, i) => {
          const step = i + 1
          const active = value === step
          const filled = value !== undefined && step < value
          return (
            <Button key={i} type="button" variant="ghost" aria-pressed={active}
              data-filled={filled || undefined}
              onClick={(event) => onValue(step, event.detail === 0)}>{step}</Button>
          )
        })}
      </div>
      {!compact && <div className="intensity-labels"><span>{t.subtle}</span><span>{t.intense}</span></div>}
    </fieldset>
  )
})

function gradesEqual(a: Grade[], b: Grade[]) {
  if (a.length !== b.length) return false
  for (let i = 0; i < a.length; i += 1) {
    if (a[i].id !== b[i].id || a[i].value !== b[i].value || a[i].color !== b[i].color || a[i].name !== b[i].name) return false
  }
  return true
}

export default function Composer({ entry, day, open, onOpenChange, onCloseFocus, savedEmotions, onSave, language }: {
  entry?: Entry
  day: string
  open: boolean
  onOpenChange: (open: boolean) => void
  onCloseFocus: () => void
  savedEmotions: Emotion[]
  onSave: (entry: Entry, emotions?: Emotion[]) => Promise<boolean>
  language: Language
}) {
  const t = getMessages(language).composer
  const scrollDownLabel = getMessages(language).status.scrollDown
  const original = entry
  const it = language === 'it'
  const [query, setQuery] = useState('')
  const [dateOpen, setDateOpen] = useState(false)

  // Compute initial mode once (never re-runs JSON.stringify on every render!)
  const [mode, setMode] = useState<Mode>(() => {
    const isNeutral = entry?.grades[0]?.id === 'neutral'
    const isWheel = Boolean(entry?.point && gradesEqual(wheelGrades(entry.point), entry.grades))
    return isWheel || isNeutral ? 'wheel' : 'complex'
  })
  const [point, setPoint] = useState<Point | null>(() => (entry?.grades[0]?.id === 'neutral' ? center : entry?.point ?? null))
  const [constellation, setConstellation] = useState<ConstellationState>(emptyConstellation)
  const [complexGrades, setComplexGrades] = useState<ComplexSelection[]>(() => (entry?.grades[0]?.id === 'neutral' ? [] : entry?.grades ?? []))
  const [activeComplexId, setActiveComplexId] = useState<string | null>(null)
  const complexIntensity = useRef<HTMLFieldSetElement>(null)
  const complexScrollRef = useRef<HTMLDivElement>(null)
  const closeButton = useRef<HTMLButtonElement>(null)
  const [personal, setPersonal] = useState(false)
  const [personalName, setPersonalName] = useState('')
  const [personalColor, setPersonalColor] = useState('#9671a9')
  const [personalValue, setPersonalValue] = useState(0)
  const [reuse, setReuse] = useState(false)
  const [notesOpen, setNotesOpen] = useState(Boolean(entry?.note))
  const notesInput = useRef<HTMLTextAreaElement>(null)
  const [notes, setNotes] = useState(entry?.note ?? '')
  const [todayKey] = useState(() => dateKey(new Date()))
  const [entryDay, setEntryDay] = useState(day)
  const [time, setTime] = useState(() => entry?.time ?? localTime(new Date()))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(false)

  // Memoize emotion list & lowercased search index
  const indexedOptions = useMemo(
    () => [...savedEmotions, ...coreEmotions, ...complexEmotions].map((item) => ({
      item,
      search: emotionLabel(item, language).toLowerCase(),
    })),
    [language, savedEmotions],
  )

  const options = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return indexedOptions.map(({ item }) => item)
    const out: Emotion[] = []
    for (let i = 0; i < indexedOptions.length; i += 1) {
      if (indexedOptions[i].search.includes(q)) out.push(indexedOptions[i].item)
    }
    return out
  }, [indexedOptions, query])

  const isToday = entryDay === todayKey
  const personalEmotion = useMemo(
    () => ({ id: 'personal', name: personalName.trim(), color: personalColor }),
    [personalColor, personalName],
  )
  const activeComplex = complexGrades.find((item) => item.id === activeComplexId) ?? complexGrades.at(-1) ?? null
  const selectedComplexValues = useMemo(
    () => new Map(complexGrades.map((item) => [item.id, item.value])),
    [complexGrades],
  )
  const hasValidPersonal = Boolean(personalEmotion.name && personalValue)

  // Compute ONLY the active mode's grades (never evaluates all 3 modes!)
  const grades = useMemo<Grade[]>(() => {
    if (mode === 'wheel') return point ? wheelGrades(point) : []
    if (mode === 'custom') return constellationGrades(constellation.values, constellation.neutral)
    const clean = complexGrades.map((item) => grade(item, item.value))
    if (personal) {
      return hasValidPersonal
        ? [...clean.filter((item) => item.value > 0), grade(personalEmotion, personalValue)]
        : []
    }
    return clean
  }, [complexGrades, constellation.neutral, constellation.values, hasValidPersonal, mode, personal, personalEmotion, personalValue, point])

  const canSave = validGrades(grades) && Boolean(entryDay) && entryDay <= todayKey

  function resolvePersonalEmotion(): Emotion {
    const lower = personalEmotion.name.toLowerCase()
    return savedEmotions.find((emotion) => emotion.name.toLowerCase() === lower &&
      emotion.color === personalEmotion.color) ?? { ...personalEmotion, id: createId() }
  }

  const toggleComplexEmotion = useCallback((emotion: Emotion) => {
    setComplexGrades((current) => {
      const exists = current.some((item) => item.id === emotion.id)
      if (exists) {
        const next = current.filter((item) => item.id !== emotion.id)
        setActiveComplexId((prev) => (prev === emotion.id ? next.at(-1)?.id ?? null : prev))
        return next
      }
      setQuery('')
      setActiveComplexId(emotion.id)
      requestAnimationFrame(() => complexIntensity.current?.focus())
      return [...current, grade(emotion, 0)]
    })
  }, [])

  const rateComplexEmotion = useCallback((id: string, value: number) => {
    setComplexGrades((current) => current.map((item) => item.id === id ? { ...item, value } : item))
  }, [])

  function removeComplexEmotion(id: string) {
    const next = complexGrades.filter((item) => item.id !== id)
    setComplexGrades(next)
    if (activeComplexId === id) setActiveComplexId(next.at(-1)?.id ?? null)
  }

  function addPersonalToComplex() {
    if (!hasValidPersonal) return
    const resolved = resolvePersonalEmotion()
    const nextItem: ComplexSelection = { ...grade(resolved, personalValue), saveForFuture: reuse }
    setComplexGrades((current) => {
      const exists = current.some((item) => item.id === resolved.id)
      return exists ? current.map((item) => item.id === resolved.id ? nextItem : item) : [...current, nextItem]
    })
    setActiveComplexId(resolved.id)
    setPersonalName('')
    setPersonalValue(0)
    setReuse(false)
    setPersonal(false)
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!canSave || saving) return
    setSaving(true)
    setError(false)
    try {
      const customEmotion = mode === 'complex' && personal && hasValidPersonal ? resolvePersonalEmotion() : undefined
      const emotionsToSave: Emotion[] = []
      let keptGrades = grades
      if (mode === 'complex') {
        const byId = new Map<string, Grade>()
        for (const item of complexGrades) {
          if (personal && item.value <= 0) continue
          const clean: Grade = { id: item.id, name: item.name, color: item.color, value: item.value }
          byId.set(clean.id, clean)
          if (item.saveForFuture) emotionsToSave.push(emotionValue(clean))
        }
        if (customEmotion) {
          byId.set(customEmotion.id, grade(customEmotion, personalValue))
          if (reuse) emotionsToSave.push(emotionValue(customEmotion))
        }
        keptGrades = [...byId.values()].sort((a, b) => b.value - a.value)
      }
      const nextEntry: Entry = {
        id: original?.id ?? createId(),
        day: entryDay,
        time: time || localTime(new Date()),
        grades: keptGrades,
        note: notes.trim(),
        ...(mode === 'wheel' && point ? { point } : {}),
      }
      if (await onSave(nextEntry, emotionsToSave)) onOpenChange(false)
      else setError(true)
    } catch {
      setError(true)
    } finally {
      setSaving(false)
    }
  }

  const initialTime = useRef(time)
  function changeOpen(next: boolean) {
    if (saving) return
    const dirty = notes !== (original?.note ?? '') || entryDay !== day || time !== initialTime.current ||
      personalName || !gradesEqual(grades, original?.grades ?? [])
    if (next || !dirty || confirm(it ? 'Scartare le modifiche?' : 'Discard changes?')) onOpenChange(next)
  }

  const activeComplexIdForRate = activeComplex?.id ?? null
  const handleRateActive = useCallback((value: number) => {
    if (activeComplexIdForRate) rateComplexEmotion(activeComplexIdForRate, value)
  }, [activeComplexIdForRate, rateComplexEmotion])

  const personalDisplayEmotion = useMemo(
    () => ({ ...personalEmotion, name: personalEmotion.name || t.personalFallback }),
    [personalEmotion, t.personalFallback],
  )

  return (
    <Drawer open={open} onOpenChange={changeOpen} autoFocus>
      <DrawerContent className="composer" data-notes={notesOpen}
        onOpenAutoFocus={(event) => { event.preventDefault(); closeButton.current?.focus() }}
        onCloseAutoFocus={(event) => { event.preventDefault(); onCloseFocus() }}>
        <Collapsible open={notesOpen} onOpenChange={(next) => {
          setNotesOpen(next)
          if (next) requestAnimationFrame(() => notesInput.current?.focus())
        }} asChild>
          <form className="composer-form" onKeyDown={e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); e.currentTarget.requestSubmit() } }} onSubmit={submit}>
            <DrawerHeader className="composer-header">
              <DrawerTitle>{original ? (it ? 'Modifica voce' : 'Edit entry') : isToday ? t.titleToday : t.titlePast}</DrawerTitle>
              <DrawerClose asChild><Button ref={closeButton} variant="ghost" size="icon-lg" className="composer-close" aria-label={t.closeAria} disabled={saving}><X size={16} /></Button></DrawerClose>
              <DrawerDescription className="sr-only">{t.description}</DrawerDescription>
              <button type="button" className="date-summary" aria-expanded={dateOpen} onClick={() => setDateOpen(!dateOpen)}><CalendarDays size={16} />{isToday ? (it ? 'Oggi' : 'Today') : entryDay} · {time}</button>
              {dateOpen && <div className="datetime-fields" data-vaul-no-drag="">
                <div className="date-field">
                  <Label htmlFor="entry-day"><CalendarDays size={15} aria-hidden /><span className="sr-only">{t.dateLabel}</span></Label>
                  <Input id="entry-day" type="date" max={todayKey} value={entryDay}
                    onChange={(event) => { if (event.target.value && event.target.value <= todayKey) setEntryDay(event.target.value) }} />
                </div>
                <div className="time-field">
                  <Label htmlFor="entry-time"><Clock3 size={15} aria-hidden /><span className="sr-only">{t.timeLabel}</span></Label>
                  <Input id="entry-time" type="time" value={time} onChange={(event) => setTime(event.target.value)} />
                </div>
              </div>
              }
            </DrawerHeader>
            <div className="composer-body" data-vaul-no-drag="">
              <Tabs value={mode} onValueChange={(value) => setMode(value as Mode)}>
                <TabsList className="composer-tabs" aria-label={t.modeAria}>
                  {[entryModes[2], entryModes[0], entryModes[1]].map(({ id, icon: Icon }) => (
                    <TabsTrigger key={id} value={id}><Icon />{t.modes[id]}</TabsTrigger>
                  ))}
                </TabsList>
                <TabsContent value="wheel"><WheelPicker point={point} onPoint={setPoint} language={language} /></TabsContent>
                <TabsContent value="custom"><ConstellationPicker state={constellation} onChange={setConstellation} language={language} /></TabsContent>
                <TabsContent value="complex" className="composer-complex-panel">
                  <div className="complex-toolbar">
                    {!personal && (
                      <div className="complex-search">
                        <Search size={15} aria-hidden />
                        <Input type="search" aria-label={it ? 'Cerca un’emozione' : 'Search emotions'}
                          placeholder={it ? 'Cerca un’emozione' : 'Search emotions'} value={query} onChange={event => setQuery(event.target.value)} />
                      </div>
                    )}
                    <Button type="button" variant="outline" className="personal-toggle" aria-pressed={personal}
                      aria-label={personal ? t.backToList : t.nameYourOwn}
                      onClick={() => setPersonal(!personal)}>
                      {personal ? <ArrowLeft /> : <Plus />} {personal ? t.backToList : (it ? 'Crea' : 'New')}
                    </Button>
                  </div>
                  {personal ? (
                    <div ref={complexScrollRef} className="composer-complex-scroll">
                      <div className="personal-fields">
                        <div className="field">
                          <Label htmlFor="emotion-name">{t.emotionName}</Label>
                          <Input id="emotion-name" maxLength={40} value={personalName} onChange={(event) => setPersonalName(event.target.value)} />
                        </div>
                        <div className="field">
                          <Label htmlFor="emotion-color">{t.emotionColor}</Label>
                          <Input id="emotion-color" type="color" value={personalColor} onChange={(event) => setPersonalColor(event.target.value)} />
                        </div>
                        <Intensity emotion={personalDisplayEmotion} value={personalValue} onValue={setPersonalValue} language={language} />
                        <Label className="reuse-emotion"><Switch checked={reuse} onCheckedChange={setReuse} /> {t.saveEmotionFuture}</Label>
                        <Button type="button" variant="secondary" className="personal-add" disabled={!hasValidPersonal} onClick={addPersonalToComplex}>
                          <Plus /> {t.addPersonalToBlend}
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="complex-list-wrap">
                        <div ref={complexScrollRef} className="composer-complex-scroll">
                          {complexGrades.length === 0 && <p className="complex-hint">{t.complexHint}</p>}
                          <EmotionChoices options={options} selectedValues={selectedComplexValues}
                            language={language} onSelect={toggleComplexEmotion} />
                        </div>
                        <ScrollHint targetRef={complexScrollRef} active={mode === 'complex' && !personal}
                          watchKey={`${open}-${mode}-${personal}-${complexGrades.length}-${notesOpen}-${query}`} label={scrollDownLabel} />
                      </div>
                      {complexGrades.length > 0 && (
                        <div className="complex-tray">
                          <div className="complex-selected" role="group" aria-label={t.complexSelectedAria}>
                            {complexGrades.map((item) => {
                              const label = emotionLabel(item, language)
                              const isActive = activeComplex?.id === item.id
                              return (
                                <div key={item.id} className="complex-chip" style={emotionStyle(item.color)}
                                  data-active={isActive} data-unrated={item.value === 0}>
                                  <button type="button" className="complex-chip-select" aria-pressed={isActive}
                                    aria-label={t.rateEmotionAria(label)} onClick={() => {
                                      setActiveComplexId(item.id)
                                      requestAnimationFrame(() => complexIntensity.current?.focus())
                                    }}>
                                    <EmotionIcon emotion={item} />
                                    <span>{label}</span>
                                    <strong>{item.value > 0 ? `${item.value}/10` : '—'}</strong>
                                  </button>
                                  <button type="button" className="complex-chip-remove"
                                    aria-label={t.removeEmotionAria(label)} onClick={() => removeComplexEmotion(item.id)}>
                                    <X size={13} aria-hidden />
                                  </button>
                                </div>
                              )
                            })}
                          </div>
                          {activeComplex && (
                            <Intensity emotion={activeComplex} value={activeComplex.value} fieldsetRef={complexIntensity}
                              onValue={handleRateActive} language={language} compact />
                          )}
                        </div>
                      )}
                    </>
                  )}
                </TabsContent>
              </Tabs>
            </div>
            <CollapsibleContent className="notes-content" data-vaul-no-drag="">
              <Label htmlFor="entry-notes" className="sr-only">{t.notesLabel}</Label>
              <Textarea id="entry-notes" ref={notesInput} placeholder={t.notesPlaceholder} rows={4} maxLength={noteLimit}
                value={notes} onChange={(event) => setNotes(event.target.value)} />
              <p>{notes.length} / {noteLimit}</p>
            </CollapsibleContent>
            <div className="composer-footer">
              {error && <p role="alert">{t.saveError}</p>}
              <CollapsibleTrigger asChild>
                <Button type="button" variant="outline"><NotebookPen /> {notesOpen ? t.hideNotes : notes ? t.editNotes : t.addNotes}</Button>
              </CollapsibleTrigger>
              <Button type="submit" disabled={!canSave || saving}><Check /> {saving ? t.saving : t.saveCheckIn}</Button>
            </div>
          </form>
        </Collapsible>
      </DrawerContent>
    </Drawer>
  )
}
