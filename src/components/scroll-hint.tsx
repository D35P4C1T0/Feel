import { useCallback, useEffect, useState } from 'react'
import type { RefObject } from 'react'
import { ChevronDown } from 'lucide-react'

function ScrollHintView({ visible, onClick, label, className = '' }: {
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
}

export function ScrollHint({ targetRef, active = true, watchKey, label, className = '' }: {
  targetRef: RefObject<HTMLElement | null>
  active?: boolean
  watchKey?: string | number
  label: string
  className?: string
}) {
  const [hasMore, setHasMore] = useState(false)

  const check = useCallback(() => {
    const el = targetRef.current
    if (!el || !active) {
      setHasMore(false)
      return
    }
    setHasMore(el.scrollHeight - el.scrollTop - el.clientHeight > 12)
  }, [active, targetRef])

  useEffect(() => {
    const el = targetRef.current
    if (!el || !active) return
    const frame = window.requestAnimationFrame(check)
    const observer = new ResizeObserver(check)
    observer.observe(el)
    if (el.firstElementChild) observer.observe(el.firstElementChild)
    el.addEventListener('scroll', check, { passive: true })
    window.addEventListener('resize', check, { passive: true })
    return () => {
      window.cancelAnimationFrame(frame)
      observer.disconnect()
      el.removeEventListener('scroll', check)
      window.removeEventListener('resize', check)
    }
  }, [active, check, targetRef, watchKey])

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
  const [hasMore, setHasMore] = useState(false)

  const check = useCallback(() => {
    if (!active) {
      setHasMore(false)
      return
    }
    const doc = document.documentElement
    setHasMore(doc.scrollHeight - window.scrollY - window.innerHeight > 32)
  }, [active])

  useEffect(() => {
    if (!active) return
    const frame = window.requestAnimationFrame(check)
    const observer = new ResizeObserver(check)
    observer.observe(document.body)
    window.addEventListener('scroll', check, { passive: true })
    window.addEventListener('resize', check, { passive: true })
    return () => {
      window.cancelAnimationFrame(frame)
      observer.disconnect()
      window.removeEventListener('scroll', check)
      window.removeEventListener('resize', check)
    }
  }, [active, check, watchKey])

  const scrollDown = useCallback(() => {
    window.scrollBy({ top: Math.max(180, Math.round(window.innerHeight * 0.55)), behavior: 'smooth' })
  }, [])

  return <ScrollHintView visible={active && hasMore} onClick={scrollDown} label={label} className="page-scroll-hint" />
}
