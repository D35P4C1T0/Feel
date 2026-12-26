import { memo, useCallback, useEffect, useRef, useState } from 'react'
import type { RefObject } from 'react'
import { ChevronDown } from 'lucide-react'

const ScrollHintView = memo(function ScrollHintView({ visible, onClick, label, className = '' }: {
  visible: boolean
  onClick: () => void
  label: string
  className?: string
}) {
  return (
    <div className={`scroll-hint ${className}`} data-visible={visible} aria-hidden={!visible}>
      <button
        type="button"
        tabIndex={visible ? 0 : -1}
        className="scroll-hint-pill"
        aria-label={label}
        onClick={onClick}
      >
        <ChevronDown size={14} aria-hidden />
      </button>
    </div>
  )
})

export function ScrollHint({ targetRef, active = true, watchKey, label, className = '' }: {
  targetRef: RefObject<HTMLElement | null>
  active?: boolean
  watchKey?: string | number
  label: string
  className?: string
}) {
  const [hasMore, setHasMore] = useState(false)
  const frameRef = useRef(0)

  const scheduleCheck = useCallback(() => {
    if (frameRef.current) return
    frameRef.current = window.requestAnimationFrame(() => {
      frameRef.current = 0
      const el = targetRef.current
      if (!el || !active) {
        setHasMore(false)
        return
      }
      const next = el.scrollHeight - el.scrollTop - el.clientHeight > 12
      setHasMore((prev) => (prev === next ? prev : next))
    })
  }, [active, targetRef])

  useEffect(() => {
    const el = targetRef.current
    if (!el || !active) return
    scheduleCheck()
    const observer = new ResizeObserver(scheduleCheck)
    observer.observe(el)
    if (el.firstElementChild) observer.observe(el.firstElementChild)
    el.addEventListener('scroll', scheduleCheck, { passive: true })
    window.addEventListener('resize', scheduleCheck, { passive: true })
    return () => {
      if (frameRef.current) {
        window.cancelAnimationFrame(frameRef.current)
        frameRef.current = 0
      }
      observer.disconnect()
      el.removeEventListener('scroll', scheduleCheck)
      window.removeEventListener('resize', scheduleCheck)
    }
  }, [active, scheduleCheck, targetRef])

  useEffect(() => {
    if (active) scheduleCheck()
  }, [active, scheduleCheck, watchKey])

  const scrollDown = useCallback(() => {
    const el = targetRef.current
    if (!el) return
    el.scrollBy({ top: Math.max(120, Math.round(el.clientHeight * 0.65)), behavior: 'smooth' })
  }, [targetRef])

  return <ScrollHintView visible={active && hasMore} onClick={scrollDown} label={label} className={className} />
}

export function PageScrollHint({ active = true, watchKey, label }: {
  active?: boolean
  watchKey?: string | number
  label: string
}) {
  const [mobile, setMobile] = useState(() => typeof window !== 'undefined' && window.matchMedia('(max-width: 720px)').matches)
  const [hasMore, setHasMore] = useState(false)
  const frameRef = useRef(0)

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 720px)')
    const onChange = () => setMobile(mq.matches)
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])

  const enabled = active && mobile

  const scheduleCheck = useCallback(() => {
    if (frameRef.current) return
    frameRef.current = window.requestAnimationFrame(() => {
      frameRef.current = 0
      if (!enabled) {
        setHasMore(false)
        return
      }
      const doc = document.documentElement
      const next = doc.scrollHeight - window.scrollY - window.innerHeight > 32
      setHasMore((prev) => (prev === next ? prev : next))
    })
  }, [enabled])

  useEffect(() => {
    if (!enabled) return
    scheduleCheck()
    const observer = new ResizeObserver(scheduleCheck)
    observer.observe(document.body)
    window.addEventListener('scroll', scheduleCheck, { passive: true })
    window.addEventListener('resize', scheduleCheck, { passive: true })
    return () => {
      if (frameRef.current) {
        window.cancelAnimationFrame(frameRef.current)
        frameRef.current = 0
      }
      observer.disconnect()
      window.removeEventListener('scroll', scheduleCheck)
      window.removeEventListener('resize', scheduleCheck)
    }
  }, [enabled, scheduleCheck])

  useEffect(() => {
    if (enabled) scheduleCheck()
  }, [enabled, scheduleCheck, watchKey])

  const scrollDown = useCallback(() => {
    window.scrollBy({ top: Math.max(180, Math.round(window.innerHeight * 0.55)), behavior: 'smooth' })
  }, [])

  if (!mobile) return null
  return <ScrollHintView visible={enabled && hasMore} onClick={scrollDown} label={label} className="page-scroll-hint" />
}
