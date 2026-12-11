import { Activity, lazy, startTransition, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { AudioLines, Bell, CalendarDays, ChartNoAxesCombined, PenLine, Plus, Settings2, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { InsightsSkeleton, JournalSkeleton, SettingsSkeleton } from '@/components/page-skeleton'
import { PageScrollHint } from '@/components/scroll-hint'
import { JournalView } from '@/features/journal-view'
import { dateKey, defaultJournal, groupEntries, localTime, mergeEntries, parseDay } from '@/lib/journal'
import type { Entry, Journal, Settings } from '@/lib/journal'
import type { Emotion } from '@/lib/emotions'
import { getMessages, localeOf } from '@/lib/i18n'
import type { Language } from '@/lib/i18n'
import { boostScrollRefreshRate } from '@/lib/scroll-refresh'
import { parseBackup } from '@/lib/backup'
import { readJournal, writeJournal } from '@/lib/storage'

const loadComposer = () => import('@/features/composer')
const loadInsights = () => import('@/features/insights')
const loadSettings = () => import('@/features/settings')
const loadTheme = () => import('@/lib/theme')

const Composer = lazy(loadComposer)
const Insights = lazy(loadInsights)
const SettingsView = lazy(loadSettings)
const navigation = [
  { page: 'journal', icon: CalendarDays },
  { page: 'insights', icon: ChartNoAxesCombined },
  { page: 'settings', icon: Settings2 },
] as const
type Page = typeof navigation[number]['page']

function prefetchPage(id: Page) {
  if (id === 'insights') void loadInsights()
  else if (id === 'settings') void loadSettings()
}

function subscribeRoute(listener: () => void) {
  window.addEventListener('hashchange', listener)
  return () => window.removeEventListener('hashchange', listener)
}

function currentPage() {
  const hash = location.hash.slice(1)
  return navigation.find(({ page }) => page === hash)?.page ?? 'journal'
}

export default function App() {
  const page = useSyncExternalStore(subscribeRoute, currentPage)
  const [journal, setJournal] = useState<Journal | null>(null)
  const [readError, setReadError] = useState(false)
  const [todayKey, setTodayKey] = useState(() => dateKey(new Date()))
  const [day, setDay] = useState(todayKey)
  const [month, setMonth] = useState(() => parseDay(todayKey))
  const [draft, setDraft] = useState<{ day: string; id: number; open: boolean; entry?: Entry } | null>(null)
  const [status, setStatus] = useState('')
  const [reminder, setReminder] = useState('')
  const [warmPanels, setWarmPanels] = useState(false)
  const [deleted, setDeleted] = useState<Entry>()
  const channel = useRef<BroadcastChannel | null>(null)
  const logButton = useRef<HTMLButtonElement>(null)
  const mainRef = useRef<HTMLElement>(null)
  const prevPageRef = useRef<Page>(page)
  const today = useMemo(() => parseDay(todayKey), [todayKey])
  const days = useMemo(() => groupEntries(journal?.entries ?? []), [journal?.entries])
  const color = journal?.settings.color ?? defaultJournal.settings.color
  const activeColor = color
  const darkMode = journal?.settings.darkMode ?? false
  const language: Language = journal?.settings.language ?? defaultJournal.settings.language ?? 'it'
  const t = getMessages(language)
  const locale = localeOf(language)
  const reminderSettings = journal?.settings.reminder

  useEffect(() => {
    document.documentElement.lang = language
  }, [language])

  useEffect(() => {
    let active = true
    function refresh() {
      void readJournal().then((value) => {
        if (active) { setJournal(value); setReadError(false) }
      }).catch(() => { if (active) setReadError(true) })
    }
    refresh()
    if ('BroadcastChannel' in window) {
      channel.current = new BroadcastChannel('feel-journal')
      channel.current.onmessage = refresh
    }
    return () => { active = false; channel.current?.close(); channel.current = null }
  }, [])

  const ready = journal !== null
  useEffect(() => {
    let active = true
    let frame = 0
    const root = document.documentElement
    root.classList.toggle('dark', darkMode)
    const enableSmooth = () => {
      if (!ready) return
      frame = window.requestAnimationFrame(() => {
        if (active) root.classList.add('theme-smooth')
      })
    }
    if (activeColor === defaultJournal.settings.color) {
      if (root.style.getPropertyValue('--background') || document.getElementById('feel-theme')) {
        void loadTheme().then(({ clearTheme }) => {
          if (!active) return
          clearTheme()
          enableSmooth()
        })
      } else {
        const background = getComputedStyle(root).getPropertyValue('--background').trim()
        document.querySelector('meta[name="theme-color"]')?.setAttribute('content', background)
        enableSmooth()
      }
      return () => { active = false; window.cancelAnimationFrame(frame) }
    }
    void loadTheme().then(({ applyTheme }) => {
      if (!active) return
      applyTheme(activeColor, darkMode)
      enableSmooth()
    }).catch(() => {
      if (active) setStatus(getMessages(language).status.themeError)
    })
    return () => { active = false; window.cancelAnimationFrame(frame) }
  }, [activeColor, darkMode, language, ready])

  useLayoutEffect(() => {
    const previous = prevPageRef.current
    prevPageRef.current = page
    if (previous === page) return
    if (window.scrollY > 0) window.scrollTo(0, 0)
    const main = mainRef.current
    if (!main || typeof main.animate !== 'function') return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    main.animate(
      [
        { opacity: 0.72, transform: 'translate3d(0, 7px, 0)' },
        { opacity: 1, transform: 'translate3d(0, 0, 0)' },
      ],
      { duration: 190, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
    )
  }, [page])

  useEffect(() => {
    const warm = () => {
      void loadInsights()
      void loadSettings()
      void loadComposer()
      void loadTheme()
      startTransition(() => setWarmPanels(true))
    }
    if (typeof window.requestIdleCallback === 'function') {
      const id = window.requestIdleCallback(warm, { timeout: 600 })
      return () => window.cancelIdleCallback(id)
    }
    const timer = globalThis.setTimeout(warm, 120)
    return () => globalThis.clearTimeout(timer)
  }, [])

  useEffect(boostScrollRefreshRate, [])

  useEffect(() => {
    if (!status) return
    const timeout = window.setTimeout(() => setStatus(''), 4000)
    return () => window.clearTimeout(timeout)
  }, [status])

  const mutate = useCallback(async (change: (current: Journal) => Journal) => {
    try {
      setJournal(await writeJournal(change))
      channel.current?.postMessage('updated')
      return true
    } catch {
      setStatus(getMessages(language).status.saveError)
      return false
    }
  }, [language])

  useEffect(() => {
    let pending = false
    async function tick() {
      const date = new Date()
      const key = dateKey(date)
      setTodayKey(key)
      if (pending || !reminderSettings?.enabled || key === reminderSettings.lastDay || localTime(date) < reminderSettings.time) return
      pending = true
      let message = ''
      const saved = await mutate((current) => {
        const settings = current.settings.reminder
        if (!settings.enabled || settings.lastDay === key || localTime(date) < settings.time) return current
        message = settings.message.trim() || getMessages(current.settings.language ?? 'it').status.defaultReminder
        return { ...current, settings: { ...current.settings, reminder: { ...settings, lastDay: key } } }
      })
      pending = false
      if (!saved || !message) return
      try {
        if ('Notification' in window && Notification.permission === 'granted') {
          const registration = await navigator.serviceWorker?.getRegistration()
          if (registration?.active) {
            await registration.showNotification('Feel', { body: message, icon: './icon-192.png', tag: 'feel-reminder' })
            return
          }
          new Notification('Feel', { body: message, tag: 'feel-reminder' })
          return
        }
      } catch { /* Browser notification support varies. */ }
      setReminder(message)
    }
    const check = () => { void tick() }
    check()
    const timer = window.setInterval(check, 30_000)
    document.addEventListener('visibilitychange', check)
    return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', check) }
  }, [mutate, reminderSettings])

  function selectDate(date: Date) {
    setDay(dateKey(date))
    setMonth(date)
  }

  function selectMonth(date: Date) {
    selectDate(date > today ? today : date)
  }

  function editSettings(change: (options: Settings) => Settings) {
    return mutate((current) => ({ ...current, settings: change(current.settings) }))
  }

  async function saveEntry(entry: Entry, emotions: Emotion[] = []) {
    let wasMerged = false
    const saved = await mutate((current) => {
      const others = current.entries.filter(item => item.id !== entry.id)
      const entries = mergeEntries([...others, entry])
      wasMerged = entries.length <= others.length
      const known = new Set(current.emotions.map(({ id }) => id))
      const addedEmotions = emotions.filter((emotion) => !known.has(emotion.id))
      return {
        ...current,
        entries,
        emotions: addedEmotions.length ? [...current.emotions, ...addedEmotions] : current.emotions,
      }
    })
    if (saved) {
      location.hash = 'journal'
      selectDate(parseDay(entry.day))
      setStatus(wasMerged ? t.status.merged : t.status.saved)
    }
    return saved
  }

  async function deleteEntry(id: string) {
    const deleted = await mutate((current) => ({
      ...current,
      entries: current.entries.filter((entry) => entry.id !== id),
    }))
    if (deleted) { setDeleted(journal?.entries.find(e => e.id === id)); setStatus(t.status.deleted) }
    return deleted
  }

  async function wipeJournal() {
    const wiped = await mutate(() => ({ ...defaultJournal, settings: { ...defaultJournal.settings, language } }))
    if (wiped) {
      setReminder('')
      selectDate(today)
      setStatus(t.status.wiped)
    }
    return wiped
  }

  const canSeeCalendar = journal?.settings.layout.some(({ id, visible }) => id === 'calendar' && visible)
  const visibleDay = canSeeCalendar ? day : todayKey
  const visibleDate = parseDay(visibleDay)
  const journalDate = visibleDate.toLocaleDateString(locale, { weekday: 'long', month: 'long', day: 'numeric' })
  const journalDateShort = visibleDate.toLocaleDateString(locale, { weekday: 'short', month: 'short', day: 'numeric' })

  const it = language === 'it'
  const log = (entry?: Entry) => setDraft({ day: entry?.day ?? visibleDay, id: (draft?.id ?? 0) + 1, open: true, entry })
  async function restore(file: File) {
    try {
      const data = parseBackup(await file.text())
      if (confirm(it ? 'Sostituire il diario con il backup?' : 'Replace journal with this backup?') && await mutate(() => ({ ...data, entries: mergeEntries(data.entries) }))) {
        selectDate(today); setStatus(it ? 'Diario ripristinato' : 'Journal restored')
      }
    } catch { setStatus(it ? 'Backup non valido' : 'Invalid backup') }
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (!journal || draft?.open || document.querySelector('[role=dialog],[role=alertdialog]') || e.ctrlKey || e.metaKey || e.altKey || (e.target as HTMLElement)?.closest('input,textarea,select')) return
      if (e.key === 'n') log()
      if (e.key === 't') { selectDate(today); location.hash = 'journal' }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="header-inner">
          <a className="brand" href="#journal" aria-label={t.nav.brandAria}>
            <span><AudioLines size={22} /></span> feel<span className="brand-period">.</span>
          </a>
          <nav className="main-nav" aria-label={t.nav.ariaLabel}>
            {navigation.map(({ page: id, icon: Icon }) => (
              <Button key={id} asChild variant="ghost" className="nav-link">
                <a
                  href={`#${id}`}
                  aria-current={page === id ? 'page' : undefined}
                  onPointerEnter={() => prefetchPage(id)}
                  onPointerDown={() => prefetchPage(id)}
                  onFocus={() => prefetchPage(id)}
                >
                  <Icon />{t.nav[id]}
                </a>
              </Button>
            ))}
          </nav>
        </div>
      </header>
      <main ref={mainRef} className="main-content" id="main" data-page={page}>
        <Activity mode={page === 'journal' ? 'visible' : 'hidden'}>
          <section className="journal-hero">
            <div className="hero-rings" aria-hidden><i /><i /><i /><i /><i /><i /></div>
            <div className="hero-copy">
              <h1>{journal?.settings.name.trim() ? t.hero.greetingNamed(journal.settings.name.trim()) : t.hero.greeting}</h1>
              <time className="hero-date" dateTime={visibleDay}>
                <CalendarDays size={15} aria-hidden />
                <span className="hero-date-full">{journalDate}</span>
                <span className="hero-date-short">{journalDateShort}</span>
              </time>
              <Button ref={logButton} className="log-button" disabled={!journal || readError}
                onPointerEnter={() => void loadComposer()}
                onPointerDown={() => void loadComposer()}
                onClick={() => log()}>
                <span className="mobile-log"><PenLine />{t.journal.log}</span>
                <span className="desktop-log"><Plus /> {visibleDay === todayKey ? (it ? 'Registra per oggi' : 'Log today') : (it ? 'Registra · ' : 'Log · ') + journalDateShort}</span>
              </Button>
            </div>
          </section>
        </Activity>
        {readError ? (
          <p className="load-message" role="alert">{t.status.storageError} <Button variant="outline" onClick={() => location.reload()}>{t.status.tryAgain}</Button></p>
        ) : journal ? (
          <>
            <Activity mode={page === 'journal' ? 'visible' : 'hidden'}>
              <JournalView onEdit={log} day={visibleDay} month={month} onDay={selectDate} onMonth={selectMonth} onDelete={deleteEntry}
                onLog={() => log()}
                days={days} settings={journal.settings} today={today} language={language} />
            </Activity>
            {(warmPanels || page === 'insights') && (
              <Activity mode={page === 'insights' ? 'visible' : 'hidden'}>
                <Suspense fallback={<InsightsSkeleton label={t.status.loading} />}>
                  <Insights journal={journal} today={today} language={language} onDay={date => { selectDate(date); location.hash = 'journal' }} />
                </Suspense>
              </Activity>
            )}
            {(warmPanels || page === 'settings') && (
              <Activity mode={page === 'settings' ? 'visible' : 'hidden'}>
                <Suspense fallback={<SettingsSkeleton label={t.status.loading} />}>
                  <SettingsView restore={restore} settings={journal.settings} onChange={editSettings} onWipe={wipeJournal} language={language} />
                </Suspense>
              </Activity>
            )}
          </>
        ) : page === 'insights' ? (
          <InsightsSkeleton label={t.status.opening} />
        ) : page === 'settings' ? (
          <SettingsSkeleton label={t.status.opening} />
        ) : (
          <JournalSkeleton label={t.status.opening} />
        )}
      </main>
      <PageScrollHint active={!draft?.open} watchKey={`${page}-${day}-${journal?.entries.length ?? 0}`} label={t.status.scrollDown} />
      {draft && journal && (
        <Suspense fallback={null}>
          <Composer entry={draft.entry} key={draft.id} day={draft.day} open={draft.open} savedEmotions={journal.emotions} onSave={saveEntry}
            onOpenChange={(open) => setDraft({ ...draft, open })} onCloseFocus={() => logButton.current?.focus()} language={language} />
        </Suspense>
      )}

      {status && <div className="app-status" role="status">{status}
        {status === t.status.deleted && deleted && <button className="underline ml-3" onClick={() => void saveEntry(deleted)}>{it ? 'Annulla' : 'Undo'}</button>}</div>}
      {reminder && (
        <div className="reminder-toast" role="status">
          <Bell size={18} /> <p>{reminder}</p>
          <Button variant="ghost" size="icon-lg" aria-label={t.status.dismissReminder} onClick={() => setReminder('')}><X /></Button>
        </div>
      )}
    </div>
  )
}
