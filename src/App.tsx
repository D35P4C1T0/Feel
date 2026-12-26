import { Activity, lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { AudioLines, Bell, CalendarDays, ChartNoAxesCombined, PenLine, Plus, Settings2, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { InsightsSkeleton, JournalSkeleton, SettingsSkeleton } from '@/components/page-skeleton'
import { PageScrollHint } from '@/components/scroll-hint'
import { JournalView } from '@/features/journal-view'
import { cachedDateFormatter, dateKey, defaultJournal, groupEntries, localTime, mergeEntries, parseDay, summarizeDays } from '@/lib/journal'
import type { Entry, Journal, Settings } from '@/lib/journal'
import type { Emotion } from '@/lib/emotions'
import { getMessages, localeOf } from '@/lib/i18n'
import type { Language } from '@/lib/i18n'
import { boostScrollRefreshRate } from '@/lib/scroll-refresh'
import { parseBackup } from '@/lib/backup'
import { readJournal, readSettings, writeEmotions, writeEntries, writeJournal, writeSettings } from '@/lib/storage'
import { applyPresetTheme, clearPresetTheme, hasPresetTheme } from '@/lib/theme-presets'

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
  const [visitedInsights, setVisitedInsights] = useState(() => currentPage() === 'insights')
  const [visitedSettings, setVisitedSettings] = useState(() => currentPage() === 'settings')
  const [deleted, setDeleted] = useState<Entry>()
  const channel = useRef<BroadcastChannel | null>(null)
  const logButton = useRef<HTMLButtonElement>(null)
  const mainRef = useRef<HTMLElement>(null)
  const prevPageRef = useRef<Page>(page)
  const themeReadyRef = useRef(false)

  const today = useMemo(() => parseDay(todayKey), [todayKey])
  const entries = journal?.entries
  const days = useMemo(() => groupEntries(entries ?? []), [entries])
  const daySummaries = useMemo(() => summarizeDays(days), [days])
  const color = journal?.settings.color ?? defaultJournal.settings.color
  const darkMode = journal?.settings.darkMode ?? false
  const language: Language = journal?.settings.language ?? defaultJournal.settings.language ?? 'it'
  const t = getMessages(language)
  const locale = localeOf(language)
  const reminderSettings = journal?.settings.reminder

  // Mount Insights/Settings lazily only once actually visited (never eagerly on boot)
  if (page === 'insights' && !visitedInsights) setVisitedInsights(true)
  if (page === 'settings' && !visitedSettings) setVisitedSettings(true)

  const languageRef = useRef(language)
  useEffect(() => {
    languageRef.current = language
    document.documentElement.lang = language
  }, [language])

  useEffect(() => {
    let active = true
    function refreshAll() {
      void readJournal().then((value) => {
        if (active) { setJournal(value); setReadError(false) }
      }).catch(() => { if (active) setReadError(true) })
    }
    function refreshSettingsOnly() {
      void readSettings().then((settings) => {
        if (active) {
          setJournal((prev) => (prev ? { ...prev, settings } : prev))
        }
      }).catch(() => {})
    }
    refreshAll()
    if ('BroadcastChannel' in window) {
      channel.current = new BroadcastChannel('feel-journal')
      channel.current.onmessage = (event) => {
        if (event.data === 'settings') refreshSettingsOnly()
        else refreshAll()
      }
    }
    return () => { active = false; channel.current?.close(); channel.current = null }
  }, [])

  const ready = journal !== null
  useEffect(() => {
    let active = true
    const root = document.documentElement
    const applyDom = () => {
      root.classList.toggle('dark', darkMode)
      if (color === defaultJournal.settings.color) {
        clearPresetTheme(darkMode)
        return true
      }
      return applyPresetTheme(color, darkMode)
    }

    const runWithTransition = (fn: () => void) => {
      if (
        themeReadyRef.current &&
        typeof document.startViewTransition === 'function' &&
        !window.matchMedia('(prefers-reduced-motion: reduce)').matches
      ) {
        document.startViewTransition(fn)
      } else {
        fn()
      }
    }

    const isPreset = color === defaultJournal.settings.color || hasPresetTheme(color)
    if (isPreset) {
      runWithTransition(() => {
        applyDom()
      })
      if (ready) themeReadyRef.current = true
      return () => { active = false }
    }

    // Custom user-picked color outside the 6 built-in presets: lazy-load @material/material-color-utilities
    void loadTheme().then(({ applyTheme }) => {
      if (!active) return
      runWithTransition(() => {
        root.classList.toggle('dark', darkMode)
        applyTheme(color, darkMode)
      })
      if (ready) themeReadyRef.current = true
    }).catch(() => {
      if (active) setStatus(getMessages(languageRef.current).status.themeError)
    })
    return () => { active = false }
  }, [color, darkMode, ready])

  useLayoutEffect(() => {
    const previous = prevPageRef.current
    prevPageRef.current = page
    if (previous === page) return
    window.scrollTo(0, 0)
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

  useEffect(boostScrollRefreshRate, [])

  useEffect(() => {
    if (!status) return
    const timeout = window.setTimeout(() => setStatus(''), 4000)
    return () => window.clearTimeout(timeout)
  }, [status])

  // Settings-only persistence: touches ONLY tiny 'feel-settings-v1' key and keeps entries/emotions references intact!
  const editSettings = useCallback(async (change: (options: Settings) => Settings) => {
    try {
      const nextSettings = await writeSettings(change)
      setJournal((prev) => (prev ? { ...prev, settings: nextSettings } : prev))
      channel.current?.postMessage('settings')
      return true
    } catch {
      setStatus(getMessages(language).status.saveError)
      return false
    }
  }, [language])

  const mutateFull = useCallback(async (change: (current: Journal) => Journal) => {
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
      setTodayKey((prev) => (prev === key ? prev : key))
      if (pending || !reminderSettings?.enabled || key === reminderSettings.lastDay || localTime(date) < reminderSettings.time) return
      pending = true
      let message = ''
      const saved = await editSettings((current) => {
        const settings = current.reminder
        if (!settings.enabled || settings.lastDay === key || localTime(date) < settings.time) return current
        message = settings.message.trim() || getMessages(current.language ?? 'it').status.defaultReminder
        return { ...current, reminder: { ...settings, lastDay: key } }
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
  }, [editSettings, reminderSettings])

  const selectDate = useCallback((date: Date) => {
    setDay(dateKey(date))
    setMonth(date)
  }, [])

  const selectMonth = useCallback((date: Date) => {
    selectDate(date > today ? today : date)
  }, [selectDate, today])

  const saveEntry = useCallback(async (entry: Entry, emotions: Emotion[] = []) => {
    let wasMerged = false
    try {
      const nextEntries = await writeEntries((current) => {
        const others = current.filter((item) => item.id !== entry.id)
        const merged = mergeEntries([...others, entry])
        wasMerged = merged.length <= others.length
        return merged
      })
      let nextEmotions: Emotion[] | undefined
      if (emotions.length > 0) {
        nextEmotions = await writeEmotions((current) => {
          const known = new Set(current.map(({ id }) => id))
          const added = emotions.filter((emotion) => !known.has(emotion.id))
          return added.length ? [...current, ...added] : current
        })
      }
      setJournal((prev) => prev ? {
        ...prev,
        entries: nextEntries,
        ...(nextEmotions ? { emotions: nextEmotions } : {}),
      } : prev)
      channel.current?.postMessage('updated')
      location.hash = 'journal'
      selectDate(parseDay(entry.day))
      setStatus(wasMerged ? getMessages(language).status.merged : getMessages(language).status.saved)
      return true
    } catch {
      setStatus(getMessages(language).status.saveError)
      return false
    }
  }, [language, selectDate])

  const deleteEntry = useCallback(async (id: string) => {
    let removedEntry: Entry | undefined
    try {
      const nextEntries = await writeEntries((current) => {
        removedEntry = current.find((entry) => entry.id === id)
        return current.filter((entry) => entry.id !== id)
      })
      setJournal((prev) => (prev ? { ...prev, entries: nextEntries } : prev))
      channel.current?.postMessage('updated')
      if (removedEntry) setDeleted(removedEntry)
      setStatus(getMessages(language).status.deleted)
      return true
    } catch {
      setStatus(getMessages(language).status.saveError)
      return false
    }
  }, [language])

  const wipeJournal = useCallback(async () => {
    const wiped = await mutateFull(() => ({ ...defaultJournal, settings: { ...defaultJournal.settings, language } }))
    if (wiped) {
      setReminder('')
      selectDate(today)
      setStatus(getMessages(language).status.wiped)
    }
    return wiped
  }, [language, mutateFull, selectDate, today])

  const canSeeCalendar = journal?.settings.layout.some(({ id, visible }) => id === 'calendar' && visible)
  const visibleDay = canSeeCalendar ? day : todayKey
  const visibleDate = useMemo(() => parseDay(visibleDay), [visibleDay])
  const journalDate = useMemo(
    () => cachedDateFormatter(locale, 'hero-full', { weekday: 'long', month: 'long', day: 'numeric' }).format(visibleDate),
    [locale, visibleDate],
  )
  const journalDateShort = useMemo(
    () => cachedDateFormatter(locale, 'hero-short', { weekday: 'short', month: 'short', day: 'numeric' }).format(visibleDate),
    [locale, visibleDate],
  )

  const it = language === 'it'
  const log = useCallback((entry?: Entry) => {
    setDraft((prev) => ({ day: entry?.day ?? visibleDay, id: (prev?.id ?? 0) + 1, open: true, entry }))
  }, [visibleDay])

  const restore = useCallback(async (file: File) => {
    try {
      const data = parseBackup(await file.text())
      if (confirm(it ? 'Sostituire il diario con il backup?' : 'Replace journal with this backup?') && await mutateFull(() => ({ ...data, entries: mergeEntries(data.entries) }))) {
        selectDate(today)
        setStatus(it ? 'Diario ripristinato' : 'Journal restored')
      }
    } catch { setStatus(it ? 'Backup non valido' : 'Invalid backup') }
  }, [it, mutateFull, selectDate, today])

  const openInsightsDay = useCallback((date: Date) => {
    selectDate(date)
    location.hash = 'journal'
  }, [selectDate])

  // Register global keyboard listener ONCE using a ref updated via effect
  const draftOpen = Boolean(draft?.open)
  const shortcutRef = useRef({ ready, draftOpen, log, selectDate, today })
  useEffect(() => {
    shortcutRef.current = { ready, draftOpen, log, selectDate, today }
  }, [draftOpen, log, ready, selectDate, today])
  useEffect(() => {
    function key(e: KeyboardEvent) {
      const s = shortcutRef.current
      if (!s.ready || s.draftOpen || document.querySelector('[role=dialog],[role=alertdialog]') || e.ctrlKey || e.metaKey || e.altKey || (e.target as HTMLElement)?.closest('input,textarea,select')) return
      if (e.key === 'n') s.log()
      if (e.key === 't') { s.selectDate(s.today); location.hash = 'journal' }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [])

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
              <JournalView
                onEdit={log}
                day={visibleDay}
                month={month}
                onDay={selectDate}
                onMonth={selectMonth}
                onDelete={deleteEntry}
                onLog={log}
                days={days}
                daySummaries={daySummaries}
                layout={journal.settings.layout}
                weekStartsOn={journal.settings.weekStartsOn}
                today={today}
                todayKey={todayKey}
                language={language}
              />
            </Activity>
            {visitedInsights && (
              <Activity mode={page === 'insights' ? 'visible' : 'hidden'}>
                <Suspense fallback={<InsightsSkeleton label={t.status.loading} />}>
                  <Insights
                    entries={journal.entries}
                    emotions={journal.emotions}
                    days={days}
                    weekStartsOn={journal.settings.weekStartsOn}
                    today={today}
                    todayKey={todayKey}
                    language={language}
                    onDay={openInsightsDay}
                  />
                </Suspense>
              </Activity>
            )}
            {visitedSettings && (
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
