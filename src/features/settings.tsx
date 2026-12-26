import { memo, useEffect, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent, PointerEvent } from 'react'
import { Bell, CalendarDays, Check, ChevronDown, Download, GripVertical, LayoutGrid, Palette, Shield, Trash2 } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogMedia, AlertDialogTitle, AlertDialogTrigger } from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { NativeSelect } from '@/components/ui/native-select'
import { Switch } from '@/components/ui/switch'
import { cachedDateFormatter, defaultJournal } from '@/lib/journal'
import type { Section, Settings as Preferences } from '@/lib/journal'
import { getMessages, languages, localeOf } from '@/lib/i18n'
import type { Language } from '@/lib/i18n'
import { readJournal } from '@/lib/storage'
import { emotionStyle } from '@/lib/emotions'

const swatches = [
  { name: 'Terracotta', color: defaultJournal.settings.color }, { name: 'Apricot', color: '#cd7c54' },
  { name: 'Moss', color: '#6c8459' }, { name: 'Lagoon', color: '#4d8185' },
  { name: 'Lavender', color: '#8a72b3' }, { name: 'Rose', color: '#b76586' },
]

function SettingsTitle({ icon: Icon, children }: { icon: LucideIcon; children: string }) {
  return (
    <span className="settings-title">
      <span className="settings-icon"><Icon aria-hidden /></span>
      <span>{children}</span>
    </span>
  )
}

function swapItems<T>(list: T[], from: number, to: number): T[] {
  if (from === to || from < 0 || to < 0 || from >= list.length || to >= list.length) return list
  const next = list.slice()
  const [moved] = next.splice(from, 1)
  next.splice(to, 0, moved)
  return next
}

const Settings = memo(function Settings({ restore, settings, onChange, onWipe, language }: {
  restore: (file: File) => void
  settings: Preferences
  onChange: (change: (current: Preferences) => Preferences) => Promise<boolean>
  onWipe: () => Promise<boolean>
  language: Language
}) {
  const t = getMessages(language).settings
  const defaultReminderMessage = getMessages(language).status.defaultReminder
  const locale = localeOf(language)
  const weekdays = useMemo(() => {
    const fmt = cachedDateFormatter(locale, 'weekday-long', { weekday: 'long' })
    return Array.from({ length: 7 }, (_, index) => {
      const label = fmt.format(new Date(2023, 0, index + 1))
      return label.charAt(0).toUpperCase() + label.slice(1)
    })
  }, [locale])
  const deletePhrase = t.deletePhrase
  const [wipeOpen, setWipeOpen] = useState(false)
  const [confirmation, setConfirmation] = useState('')
  const [deleting, setDeleting] = useState(false)
  const [wipeError, setWipeError] = useState(false)
  const [exportError, setExportError] = useState(false)
  const [dragState, setDragState] = useState<{ index: number; dy: number } | null>(null)
  const dragRef = useRef<{ index: number; startY: number; rowHeight: number; pointerId: number } | null>(null)
  const rowRefs = useRef<(HTMLLIElement | null)[]>([])
  const nameInput = useRef<HTMLInputElement>(null)
  const messageInput = useRef<HTMLInputElement>(null)
  const nameTimer = useRef<number>(0)
  const messageTimer = useRef<number>(0)

  useEffect(() => () => {
    window.clearTimeout(nameTimer.current)
    window.clearTimeout(messageTimer.current)
  }, [])

  useEffect(() => {
    const fields = [[nameInput.current, settings.name], [messageInput.current, settings.reminder.message]] as const
    for (const [input, value] of fields) {
      if (input && input !== document.activeElement) input.value = value
    }
  }, [settings.name, settings.reminder.message])

  function patch(fields: Partial<Preferences>) {
    return onChange((current) => ({ ...current, ...fields }))
  }

  function patchReminder(fields: Partial<Preferences['reminder']>) {
    return onChange((current) => ({ ...current, reminder: { ...current.reminder, ...fields } }))
  }

  function scheduleNameSave(value: string, immediate = false) {
    window.clearTimeout(nameTimer.current)
    if (immediate) {
      if (value !== settings.name) void patch({ name: value })
      return
    }
    nameTimer.current = window.setTimeout(() => { void patch({ name: value }) }, 250)
  }

  function scheduleMessageSave(value: string, immediate = false) {
    window.clearTimeout(messageTimer.current)
    if (immediate) {
      if (value !== settings.reminder.message) void patchReminder({ message: value })
      return
    }
    messageTimer.current = window.setTimeout(() => { void patchReminder({ message: value }) }, 250)
  }

  async function toggleReminders(enabled: boolean) {
    if (enabled && 'Notification' in window && Notification.permission === 'default') {
      try { await Notification.requestPermission() } catch { /* Use the in-app reminder. */ }
    }
    await patchReminder({ enabled })
  }

  function reorderLayout(from: number, to: number) {
    if (from === to) return
    void onChange((current) => ({ ...current, layout: swapItems(current.layout, from, to) }))
  }

  function handleDragDown(event: PointerEvent<HTMLButtonElement>, index: number) {
    if (event.pointerType === 'mouse' && event.button !== 0) return
    const row = rowRefs.current[index]
    const rowHeight = row ? row.getBoundingClientRect().height + 5 : 48
    dragRef.current = { index, startY: event.clientY, rowHeight, pointerId: event.pointerId }
    try { event.currentTarget.setPointerCapture(event.pointerId) } catch { /* ignore */ }
    setDragState({ index, dy: 0 })
  }

  function handleDragMove(event: PointerEvent<HTMLButtonElement>) {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== event.pointerId) return
    const dy = event.clientY - drag.startY
    const maxOffset = drag.rowHeight
    setDragState({ index: drag.index, dy: Math.max(-maxOffset, Math.min(maxOffset, dy)) })
  }

  function handleDragEnd(event: PointerEvent<HTMLButtonElement>) {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== event.pointerId) return
    dragRef.current = null
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      try { event.currentTarget.releasePointerCapture(event.pointerId) } catch { /* ignore */ }
    }
    const dy = event.clientY - drag.startY
    setDragState(null)
    if (Math.abs(dy) >= drag.rowHeight * 0.45) {
      const target = Math.max(0, Math.min(settings.layout.length - 1, drag.index + (dy > 0 ? 1 : -1)))
      reorderLayout(drag.index, target)
    }
  }

  function handleDragKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    if (event.key === 'ArrowUp' && index > 0) {
      event.preventDefault()
      reorderLayout(index, index - 1)
    } else if (event.key === 'ArrowDown' && index < settings.layout.length - 1) {
      event.preventDefault()
      reorderLayout(index, index + 1)
    } else if (event.key === ' ' || event.key === 'Enter') {
      event.preventDefault()
      const target = index === 0 ? 1 : 0
      reorderLayout(index, target)
    }
  }

  async function download() {
    setExportError(false)
    try {
      const journal = await readJournal()
      const blob = new Blob([JSON.stringify({ version: 1, exportedAt: new Date().toISOString(), ...journal }, null, 2)], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = 'feel-journal.json'
      document.body.append(link)
      link.click()
      link.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch {
      setExportError(true)
    }
  }

  async function wipe() {
    if (confirmation !== deletePhrase || deleting) return
    setDeleting(true)
    setWipeError(false)
    if (await onWipe()) setWipeOpen(false)
    else setWipeError(true)
    setDeleting(false)
  }

  return (
    <>
      <div className="page-heading"><h1>{t.title}</h1></div>
      <div className="settings-grid">
        <div className="settings-column">
          <Card className="panel settings-panel personalize-card">
            <Collapsible defaultOpen>
              <h2>
                <CollapsibleTrigger asChild>
                  <Button variant="ghost" className="personalize-trigger">
                    <SettingsTitle icon={Palette}>{t.personalize}</SettingsTitle>
                    <span className="personalize-swatch" style={emotionStyle(settings.color)} aria-hidden />
                    <ChevronDown aria-hidden className="personalize-chevron" />
                  </Button>
                </CollapsibleTrigger>
              </h2>
              <CollapsibleContent>
                <div className="personalize-fields">
                  <div className="field">
                    <Label htmlFor="name">{t.yourName}</Label>
                    <Input id="name" ref={nameInput} autoComplete="given-name" placeholder={t.namePlaceholder} defaultValue={settings.name} maxLength={48}
                      onChange={(event) => scheduleNameSave(event.target.value)}
                      onBlur={(event) => scheduleNameSave(event.target.value, true)} />
                  </div>
                  <div className="field">
                    <Label htmlFor="language">{t.language}</Label>
                    <NativeSelect id="language" value={language}
                      onChange={(event) => void patch({ language: event.target.value as Language })}>
                      {languages.map(({ id, label }) => <option value={id} key={id}>{label}</option>)}
                    </NativeSelect>
                  </div>
                  <div className="field" style={{ gridColumn: '1 / -1' }}>
                    <Label htmlFor="theme-color">{t.themeColor}</Label>
                    <div className="theme-colors">
                      {swatches.map(({ name, color }) => {
                        const swatchLabel = t.swatches[name] ?? name
                        return (
                          <Button key={color} variant="ghost" size="icon-lg" className="color-swatch" style={emotionStyle(color)}
                            aria-label={swatchLabel} title={swatchLabel} aria-pressed={settings.color === color} onClick={() => void patch({ color })}>
                            {settings.color === color && <Check />}
                          </Button>
                        )
                      })}
                      <Input id="theme-color" type="color" value={settings.color} onChange={(event) => void patch({ color: event.target.value })} />
                    </div>
                  </div>
                  <div className="setting-row personalize-dark">
                    <Label htmlFor="dark-mode">{t.darkTheme}</Label>
                    <Switch id="dark-mode" checked={settings.darkMode ?? false} onCheckedChange={(darkMode) => void patch({ darkMode })} />
                  </div>
                </div>
              </CollapsibleContent>
            </Collapsible>
          </Card>
          <Card className="panel settings-panel journal-layout-panel">
            <h2><SettingsTitle icon={LayoutGrid}>{t.journalLayout}</SettingsTitle></h2>
            <p>{t.journalLayoutDesc}</p>
            <ul className="layout-options">
              {settings.layout.map((section, index) => {
                const label = t.sections[section.id as Section]
                const isDragging = dragState?.index === index
                const style = isDragging
                  ? { transform: `translate3d(0, ${dragState.dy}px, 0)`, zIndex: 2 }
                  : undefined
                return (
                  <li
                    key={section.id}
                    ref={(el) => { rowRefs.current[index] = el }}
                    style={style}
                    className="layout-row"
                  >
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-lg"
                      className="drag-handle"
                      aria-label={t.reorderAria(label)}
                      onPointerDown={(event) => handleDragDown(event, index)}
                      onPointerMove={handleDragMove}
                      onPointerUp={handleDragEnd}
                      onPointerCancel={handleDragEnd}
                      onKeyDown={(event) => handleDragKeyDown(event, index)}
                    >
                      <GripVertical />
                    </Button>
                    <Label htmlFor={`show-${section.id}`}>{label}</Label>
                    <Switch
                      id={`show-${section.id}`}
                      checked={section.visible}
                      onCheckedChange={(visible) =>
                        void onChange((current) => ({
                          ...current,
                          layout: current.layout.map((item) => item.id === section.id ? { ...item, visible } : item),
                        }))
                      }
                      aria-label={t.showAria(label)}
                    />
                  </li>
                )
              })}
            </ul>
          </Card>
          <Card className="panel settings-panel">
            <h2><SettingsTitle icon={CalendarDays}>{t.calendar}</SettingsTitle></h2>
            <div className="field">
              <Label htmlFor="week-start">{t.firstDayOfWeek}</Label>
              <NativeSelect id="week-start" value={settings.weekStartsOn} onChange={(event) => void patch({ weekStartsOn: Number(event.target.value) as Preferences['weekStartsOn'] })}>
                {weekdays.map((day, index) => <option value={index} key={day}>{day}</option>)}
              </NativeSelect>
            </div>
          </Card>
        </div>
        <div className="settings-column">
          <Card className="panel settings-panel">
            <h2><SettingsTitle icon={Bell}>{t.reminders}</SettingsTitle></h2>
            <div className="setting-row">
              <Label htmlFor="reminder-enabled">{t.dailyReminder}</Label>
              <Switch id="reminder-enabled" checked={settings.reminder.enabled} onCheckedChange={(enabled) => void toggleReminders(enabled)} />
            </div>
            <p>{t.remindersDesc}</p>
            {settings.reminder.enabled && (
              <div className="reminder-fields">
                <div className="field">
                  <Label htmlFor="reminder-time">{t.time}</Label>
                  <Input id="reminder-time" type="time" value={settings.reminder.time}
                    onChange={(event) => { if (event.target.value) void patchReminder({ time: event.target.value }) }} />
                </div>
                <div className="field">
                  <Label htmlFor="reminder-message">{t.message}</Label>
                  <Input id="reminder-message" ref={messageInput} defaultValue={settings.reminder.message} maxLength={120}
                    onChange={(event) => scheduleMessageSave(event.target.value)}
                    onBlur={(event) => scheduleMessageSave(event.target.value, true)}
                    placeholder={defaultReminderMessage} />
                </div>
              </div>
            )}
          </Card>
          <Card className="panel settings-panel">
            <h2><SettingsTitle icon={Shield}>{t.yourData}</SettingsTitle></h2>
            <p>{t.yourDataDesc}</p>
            <Button variant="outline" className="setting-action" onClick={() => void download()}><Download /> {t.exportData}</Button>
            <label className="restore">{language === 'it' ? 'Ripristina da backup' : 'Restore backup'}<input type="file" accept=".json" onChange={e => { const f = e.target.files?.[0]; if (f) restore(f); e.target.value = '' }} /></label>
            {exportError && <p role="alert">{t.exportError}</p>}
          </Card>
          <Card className="panel settings-panel danger-panel">
            <h2><SettingsTitle icon={Trash2}>{t.dangerZone}</SettingsTitle></h2>
            <p>{t.dangerZoneDesc}</p>
            <AlertDialog open={wipeOpen} onOpenChange={(open) => {
              if (deleting) return
              if (open) {
                setConfirmation('')
                setWipeError(false)
              }
              setWipeOpen(open)
            }}>
              <AlertDialogTrigger asChild><Button variant="destructive" className="setting-action">{t.deleteAllData}</Button></AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogMedia><Trash2 aria-hidden /></AlertDialogMedia>
                  <AlertDialogTitle>{t.deleteAllTitle}</AlertDialogTitle>
                  <AlertDialogDescription>{t.deleteAllDesc}</AlertDialogDescription>
                </AlertDialogHeader>
                <div className="field">
                  <Label htmlFor="delete-confirmation">{t.typeToConfirmBefore}<code>{deletePhrase}</code>{t.typeToConfirmAfter}</Label>
                  <Input id="delete-confirmation" value={confirmation} onChange={(event) => setConfirmation(event.target.value)}
                    autoComplete="off" autoCapitalize="none" spellCheck={false} disabled={deleting} />
                </div>
                {wipeError && <p role="alert" className="text-center text-sm text-destructive">{t.deleteError}</p>}
                <AlertDialogFooter>
                  <AlertDialogCancel variant="secondary" disabled={deleting}>{t.cancel}</AlertDialogCancel>
                  <Button variant="destructive" className="bg-destructive text-white hover:bg-destructive/90 dark:bg-destructive dark:hover:bg-destructive/90" disabled={deleting || confirmation !== deletePhrase} onClick={() => void wipe()}>
                    {deleting ? t.deleting : t.deletePermanently}
                  </Button>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </Card>
        </div>
      </div>
    </>
  )
})

export default Settings
