import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { after, before, describe, test } from 'node:test'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(__dirname, '..')
const DIST_DIR = path.join(ROOT, 'dist')

function findChromium() {
  const candidates = [
    process.env.CHROME_PATH,
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
  ].filter(Boolean)
  for (const bin of candidates) {
    if (fs.existsSync(bin)) return bin
  }
  return null
}

const CHROMIUM_BIN = findChromium()
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.woff2': 'font/woff2',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
}

function startStaticServer(rootDir) {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const urlPath = (req.url || '/').split('?')[0]
      let filePath = path.join(rootDir, urlPath === '/' ? 'index.html' : urlPath)
      if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        filePath = path.join(rootDir, 'index.html')
      }
      const ext = path.extname(filePath)
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' })
      fs.createReadStream(filePath).pipe(res)
    })
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address()
      resolve({ server, url: `http://127.0.0.1:${port}` })
    })
  })
}

class CDP {
  constructor(wsUrl) {
    this.wsUrl = wsUrl
    this.id = 0
    this.pending = new Map()
    this.events = new Map()
  }
  async connect() {
    this.ws = new WebSocket(this.wsUrl)
    await new Promise((resolve, reject) => {
      this.ws.addEventListener('open', resolve, { once: true })
      this.ws.addEventListener('error', reject, { once: true })
    })
    this.ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(ev.data)
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id)
        this.pending.delete(msg.id)
        if (msg.error) reject(new Error(`${msg.error.code}: ${msg.error.message}`))
        else resolve(msg.result)
      } else if (msg.method) {
        const handlers = this.events.get(msg.method)
        if (handlers) for (const h of handlers) h(msg.params)
      }
    })
  }
  send(method, params = {}) {
    const id = ++this.id
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject })
      this.ws.send(JSON.stringify({ id, method, params }))
    })
  }
  on(method, fn) {
    if (!this.events.has(method)) this.events.set(method, new Set())
    this.events.get(method).add(fn)
    return () => this.events.get(method)?.delete(fn)
  }
  close() {
    this.ws?.close()
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function evalJS(cdp, expression) {
  const res = await cdp.send('Runtime.evaluate', {
    expression,
    awaitPromise: true,
    returnByValue: true,
  })
  if (res.exceptionDetails) {
    throw new Error(`Page eval error: ${res.exceptionDetails.exception?.description || res.exceptionDetails.text}`)
  }
  return res.result?.value
}

async function waitFor(cdp, predicateExpr, timeoutMs = 4000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    const val = await evalJS(cdp, `Boolean(${predicateExpr})`)
    if (val) return true
    await sleep(30)
  }
  throw new Error(`Timed out waiting for: ${predicateExpr}`)
}

async function cdpClick(cdp, selector) {
  const box = await evalJS(cdp, `(() => {
    const el = document.querySelector(${JSON.stringify(selector)});
    if (!el) return null;
    el.scrollIntoView({ block: 'center', inline: 'center' });
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height };
  })()`)
  assert.ok(box && box.w > 0 && box.h > 0, `Clickable element not visible: ${selector}`)
  await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: box.x, y: box.y, button: 'left', clickCount: 1 })
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: box.x, y: box.y, button: 'left', clickCount: 1 })
}

async function setInputValue(cdp, selector, value) {
  await evalJS(cdp, `(() => {
    const el = document.querySelector(${JSON.stringify(selector)});
    if (!el) throw new Error('Missing input: ' + ${JSON.stringify(selector)});
    const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : el.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, ${JSON.stringify(value)});
    if (el.tagName === 'SELECT') {
      el.dispatchEvent(new Event('change', { bubbles: true }));
    } else {
      el.dispatchEvent(new Event('input', { bubbles: true }));
      if (el.type === 'color' || el.type === 'date' || el.type === 'time') {
        el.dispatchEvent(new Event('change', { bubbles: true }));
      }
    }
  })()`)
}

function dateOffset(offsetDays) {
  const d = new Date()
  const t = new Date(d.getFullYear(), d.getMonth(), d.getDate() + offsetDays)
  const p = (n) => String(n).padStart(2, '0')
  return `${t.getFullYear()}-${p(t.getMonth() + 1)}-${p(t.getDate())}`
}

describe('UI regression suite (Chromium CDP)', { skip: !CHROMIUM_BIN || !fs.existsSync(path.join(DIST_DIR, 'index.html')) }, () => {
  let server
  let url
  let proc
  let cdp
  let userDataDir
  const pageErrors = []

  before(async () => {
    const started = await startStaticServer(DIST_DIR)
    server = started.server
    url = started.url

    userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'feel-ui-test-'))
    proc = spawn(CHROMIUM_BIN, [
      '--headless=new',
      '--remote-debugging-port=0',
      `--user-data-dir=${userDataDir}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-background-networking',
      '--disable-extensions',
      '--disable-sync',
      '--window-size=1280,900',
      'about:blank',
    ], { stdio: ['ignore', 'pipe', 'pipe'] })

    const wsUrl = await new Promise((resolve, reject) => {
      let stderr = ''
      const timer = setTimeout(() => reject(new Error(`Chromium launch timeout: ${stderr}`)), 15000)
      proc.stderr.on('data', (chunk) => {
        stderr += chunk.toString()
        const m = stderr.match(/DevTools listening on (ws:\/\/[^\s]+)/)
        if (m) { clearTimeout(timer); resolve(m[1]) }
      })
      proc.on('exit', (code) => { clearTimeout(timer); reject(new Error(`Chromium exited ${code}: ${stderr}`)) })
    })

    const port = new URL(wsUrl).port
    const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()
    const pageTarget = targets.find((t) => t.type === 'page')
    cdp = new CDP(pageTarget.webSocketDebuggerUrl)
    await cdp.connect()

    await cdp.send('Page.enable')
    await cdp.send('Runtime.enable')
    await cdp.send('Network.enable')
    cdp.on('Runtime.exceptionThrown', (ev) => {
      pageErrors.push(ev.exceptionDetails?.exception?.description || ev.exceptionDetails?.text || 'Unknown exception')
    })
    cdp.on('Page.javascriptDialogOpening', () => {
      void cdp.send('Page.handleJavaScriptDialog', { accept: true })
    })
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 1280, height: 900, deviceScaleFactor: 2, mobile: false,
    })

    // Seed legacy monolithic key ('feel-journal-v1') to test seamless migration on first boot
    await cdp.send('Page.navigate', { url })
    await waitFor(cdp, `document.querySelector('.app-shell')`)

    const todayKey = dateOffset(0)
    const yesterdayKey = dateOffset(-1)
    const twoDaysAgoKey = dateOffset(-2)
    const lastYearKey = `${new Date().getFullYear() - 1}-06-15`

    await evalJS(cdp, `(async () => {
      if ('serviceWorker' in navigator) {
        for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister();
      }
      const legacyJournal = {
        entries: [
          {
            id: 'e-today-1',
            day: ${JSON.stringify(todayKey)},
            time: '09:15',
            grades: [
              { id: 'joy', name: 'Joy', color: '#c48927', value: 8 },
              { id: 'calmness', name: 'Calmness', color: '#51885e', value: 6 },
            ],
            note: 'Morning reflection line that is intentionally long enough to exceed two lines of clamped text so EntryNote renders the expand toggle cleanly across desktop and mobile viewports. '.repeat(3),
          },
          {
            id: 'e-today-2',
            day: ${JSON.stringify(todayKey)},
            time: '14:30',
            grades: [{ id: 'curiosity', name: 'Curiosity', color: '#3e8393', value: 7 }],
            note: 'Afternoon note',
          },
          {
            id: 'e-yesterday',
            day: ${JSON.stringify(yesterdayKey)},
            time: '18:00',
            grades: [{ id: 'sadness', name: 'Sadness', color: '#507fb3', value: 5 }],
            note: '',
          },
          {
            id: 'e-two-days',
            day: ${JSON.stringify(twoDaysAgoKey)},
            time: '11:00',
            grades: [{ id: 'anger', name: 'Anger', color: '#c8584a', value: 9 }],
            note: '',
          },
          {
            id: 'e-last-year',
            day: ${JSON.stringify(lastYearKey)},
            time: '20:00',
            grades: [{ id: 'gratitude', name: 'Gratitude', color: '#738559', value: 10 }],
            note: 'Last year memory',
          },
        ],
        emotions: [{ id: 'custom-focus', name: 'Focus', color: '#446688' }],
        settings: {
          name: 'Matteo',
          color: '#b6584f',
          darkMode: false,
          language: 'it',
          weekStartsOn: 1,
          layout: [{ id: 'calendar', visible: true }, { id: 'entries', visible: true }],
          reminder: { enabled: false, time: '20:00', message: '' },
        },
      };
      await new Promise((resolve, reject) => {
        const req = indexedDB.open('keyval-store', 1);
        req.onupgradeneeded = () => {
          if (!req.result.objectStoreNames.contains('keyval')) req.result.createObjectStore('keyval');
        };
        req.onsuccess = () => {
          const db = req.result;
          const tx = db.transaction('keyval', 'readwrite');
          const store = tx.objectStore('keyval');
          store.clear();
          store.put(legacyJournal, 'feel-journal-v1');
          tx.oncomplete = () => { db.close(); resolve(); };
          tx.onerror = () => reject(tx.error);
        };
        req.onerror = () => reject(req.error);
      });
    })()`)

    await cdp.send('Page.reload', { ignoreCache: true })
    await waitFor(cdp, `document.querySelector('.entry-list li')`)
  })

  after(() => {
    cdp?.close()
    proc?.kill('SIGKILL')
    server?.close()
    if (userDataDir) fs.rmSync(userDataDir, { recursive: true, force: true })
  })

  test('1. cold boot migrates legacy IndexedDB key, renders Journal without eager hidden Insights, and skips PageScrollHint on desktop', async () => {
    const state = await evalJS(cdp, `(async () => {
      const keys = await new Promise((resolve, reject) => {
        const req = indexedDB.open('keyval-store', 1);
        req.onsuccess = () => {
          const db = req.result;
          const tx = db.transaction('keyval', 'readonly');
          const kr = tx.objectStore('keyval').getAllKeys();
          kr.onsuccess = () => { db.close(); resolve(kr.result); };
          kr.onerror = () => reject(kr.error);
        };
      });
      return {
        keys: keys.sort(),
        heroTitle: document.querySelector('.hero-copy h1')?.textContent,
        mosaicInDom: document.querySelectorAll('.mosaic-tile').length,
        pageScrollHintInDom: Boolean(document.querySelector('.page-scroll-hint')),
        entryTimes: [...document.querySelectorAll('.entry-list .entry-time time')].map(el => el.getAttribute('dateTime')),
      };
    })()`)

    assert.deepEqual(state.keys, ['feel-emotions-v1', 'feel-entries-v1', 'feel-settings-v1'])
    assert.match(state.heroTitle, /Matteo/)
    assert.equal(state.mosaicInDom, 0, 'Insights should not be eagerly mounted on cold boot')
    assert.equal(state.pageScrollHintInDom, false, 'PageScrollHint should not mount on desktop (>720px)')
    // Sorted descending by time: 14:30 before 09:15
    assert.equal(state.entryTimes.length, 2)
    assert.ok(state.entryTimes[0].endsWith('T14:30'))
    assert.ok(state.entryTimes[1].endsWith('T09:15'))
  })

  test('2. native calendar navigation, dots, keyboard nav, month picker, EntryNote expand, and delete + undo', async () => {
    const cal = await evalJS(cdp, `({
      cells: document.querySelectorAll('.journal-calendar button[data-day]').length,
      weekdays: document.querySelectorAll('.journal-calendar .rdp-weekday').length,
      ghostsWhenIdle: document.querySelectorAll('.calendar-ghost-grid').length,
      nextDisabledOnCurrentMonth: document.querySelector('.rdp-button_next')?.disabled,
      todayDots: document.querySelectorAll('.journal-calendar button[data-selected-single="true"] .day-dot').length,
    })`)

    assert.equal(cal.cells, 42)
    assert.equal(cal.weekdays, 7)
    assert.equal(cal.ghostsWhenIdle, 0, 'Ghost swipe grids should only mount while swiping')
    assert.equal(cal.nextDisabledOnCurrentMonth, true)
    assert.equal(cal.todayDots, 3)

    // EntryNote expand/collapse toggle works cleanly on the long note
    await waitFor(cdp, `document.querySelector('.entry-note-toggle')`)
    const noteId = await evalJS(cdp, `document.querySelector('.entry-note-toggle')?.getAttribute('aria-controls')`)
    assert.ok(noteId)
    const noteBefore = await evalJS(cdp, `document.getElementById(${JSON.stringify(noteId)})?.getAttribute('data-expanded')`)
    assert.equal(noteBefore, 'false')
    await cdpClick(cdp, '.entry-note-toggle')
    await waitFor(cdp, `document.getElementById(${JSON.stringify(noteId)})?.getAttribute('data-expanded') === 'true'`)

    // Previous month & Next month navigation
    const captionBefore = await evalJS(cdp, `document.querySelector('.rdp-caption_label')?.textContent`)
    await cdpClick(cdp, '.rdp-button_previous')
    await waitFor(cdp, `document.querySelector('.rdp-caption_label')?.textContent !== ${JSON.stringify(captionBefore)}`)
    await cdpClick(cdp, '.rdp-button_next')
    await waitFor(cdp, `document.querySelector('.rdp-caption_label')?.textContent === ${JSON.stringify(captionBefore)}`)

    // MonthCaptionPicker popover opens and renders months + year select
    await cdpClick(cdp, '.month-picker-trigger')
    await waitFor(cdp, `document.querySelector('.month-picker-popover')`)
    const pickerCount = await evalJS(cdp, `document.querySelectorAll('.month-picker-cell').length`)
    assert.equal(pickerCount, 12)
    await cdpClick(cdp, '.month-picker-trigger')
    await waitFor(cdp, `!document.querySelector('.month-picker-popover')`)

    // Return to today and test keyboard ArrowLeft on selected day button
    await cdpClick(cdp, '.today-button')
    const todayKey = dateOffset(0)
    const yesterdayKey = dateOffset(-1)
    await waitFor(cdp, `document.querySelector('button[data-day="${todayKey}"][data-selected-single="true"]')`)
    await evalJS(cdp, `document.querySelector('button[data-day="${todayKey}"]')?.focus()`)
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'ArrowLeft', code: 'ArrowLeft' })
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'ArrowLeft', code: 'ArrowLeft' })
    await waitFor(cdp, `document.querySelector('button[data-day="${yesterdayKey}"][data-selected-single="true"]')`)

    // Delete yesterday's entry and Undo it
    await cdpClick(cdp, '.entry-delete')
    await waitFor(cdp, `document.querySelector('[role="alertdialog"]')`)
    await cdpClick(cdp, '[role="alertdialog"] button[data-variant="destructive"]')
    await waitFor(cdp, `!document.querySelector('[role="alertdialog"]') && Boolean(document.querySelector('.day-empty'))`)
    await waitFor(cdp, `document.querySelector('.app-status button')`)
    await sleep(260)
    await cdpClick(cdp, '.app-status button')
    await waitFor(cdp, `document.querySelector('.entry-list li')`)
  })

  test('3. Composer sheet (List search/docked tray/custom emotion, Wheel drag, Constellation, Save & reload persistence)', async () => {
    // Open Composer via desktop Log button and wait for Vaul slide-in animation to settle
    await cdpClick(cdp, '.today-button')
    await sleep(50)
    await cdpClick(cdp, '.log-button')
    await waitFor(cdp, `document.querySelector('.composer-complex-panel')`)
    await sleep(550)

    // Search filters emotion grid live ('gioia' uniquely matches Gioia)
    await setInputValue(cdp, '.complex-search input', 'gioia')
    await waitFor(cdp, `document.querySelectorAll('.emotion-choice').length === 1`)
    const filteredText = await evalJS(cdp, `document.querySelector('.emotion-choice')?.textContent`)
    assert.match(filteredText, /Gioia/)
    await setInputValue(cdp, '.complex-search input', '')
    await waitFor(cdp, `document.querySelectorAll('.emotion-choice').length >= 40`)

    // Select 2 emotions -> docked tray appears with continuous intensity track
    await cdpClick(cdp, '.emotion-choice:nth-child(2)')
    await waitFor(cdp, `document.querySelector('.complex-tray')`)
    await cdpClick(cdp, '.emotion-choice:nth-child(3)')
    await waitFor(cdp, `document.querySelectorAll('.complex-chip').length === 2`)

    // Rate active emotion = 7 -> steps 1..6 get data-filled="true", step 7 gets aria-pressed="true"
    await cdpClick(cdp, '.intensity-values button:nth-child(7)')
    await waitFor(cdp, `document.querySelector('.intensity-values button[aria-pressed="true"]')?.textContent === '7'`)
    const intensityState = await evalJS(cdp, `({
      filled: document.querySelectorAll('.intensity-values button[data-filled="true"]').length,
      pressed: document.querySelector('.intensity-values button[aria-pressed="true"]')?.textContent,
    })`)
    assert.equal(intensityState.filled, 6)
    assert.equal(intensityState.pressed, '7')

    // Layout sanity: toolbar, scroll list, docked tray, and footer do not overlap and stay inside drawer
    const layoutCheck = await evalJS(cdp, `(() => {
      const drawer = document.querySelector('.composer').getBoundingClientRect();
      const toolbar = document.querySelector('.complex-toolbar').getBoundingClientRect();
      const list = document.querySelector('.complex-list-wrap').getBoundingClientRect();
      const tray = document.querySelector('.complex-tray').getBoundingClientRect();
      const footer = document.querySelector('.composer-footer').getBoundingClientRect();
      return {
        drawerHeight: drawer.height,
        listHeight: list.height,
        ordered: toolbar.bottom <= list.top + 2 && list.bottom <= tray.top + 2 && tray.bottom <= footer.top + 2 && footer.bottom <= drawer.bottom + 2,
      };
    })()`)
    assert.ok(layoutCheck.listHeight > 120, `Emotion list should have roomy height, got ${layoutCheck.listHeight}px`)
    assert.equal(layoutCheck.ordered, true, 'Composer zones should not overlap')

    // Custom emotion creation flow
    await cdpClick(cdp, '.personal-toggle')
    await waitFor(cdp, `document.getElementById('emotion-name')`)
    await setInputValue(cdp, '#emotion-name', 'Serenità Test')
    await cdpClick(cdp, '.personal-fields .intensity-values button:nth-child(8)')
    await cdpClick(cdp, '.personal-add')
    await waitFor(cdp, `document.querySelectorAll('.complex-chip').length === 3`)

    // Switch to Wheel tab -> real drag updates SVG live & commits on pointerup
    await cdpClick(cdp, '.composer-tabs [role="tab"]:nth-child(2)')
    await waitFor(cdp, `document.querySelector('.wheel-svg')`)
    const box = await evalJS(cdp, `(() => {
      const r = document.querySelector('.wheel-svg').getBoundingClientRect();
      return { cx: r.left + r.width / 2, cy: r.top + r.height / 2, rad: Math.min(r.width, r.height) * 0.35 };
    })()`)
    await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: box.cx + box.rad * 0.7, y: box.cy - box.rad * 0.4, button: 'left', clickCount: 1 })
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: box.cx + box.rad * 0.9, y: box.cy, buttons: 1 })
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: box.cx + box.rad * 0.9, y: box.cy, button: 'left', clickCount: 1 })
    await sleep(50)
    const wheelReadout = await evalJS(cdp, `({
      text: document.querySelector('.compass-result p')?.textContent,
      canSave: !document.querySelector('.composer-footer button[type="submit"]')?.disabled,
    })`)
    assert.match(wheelReadout.text, /\/10/)
    assert.equal(wheelReadout.canSave, true)

    // Switch to Constellation tab -> Neutral button sets Neutral
    await cdpClick(cdp, '.composer-tabs [role="tab"]:nth-child(3)')
    await waitFor(cdp, `document.querySelector('.constellation-node')`)
    await cdpClick(cdp, '.compass-result button')
    const constellationReadout = await evalJS(cdp, `document.querySelector('.compass-result p')?.textContent`)
    assert.match(constellationReadout, /Neutro/)

    // Switch back to Wheel (has valid dragged point), add a note, change time so it doesn't merge, and save!
    await cdpClick(cdp, '.composer-tabs [role="tab"]:nth-child(2)')
    await waitFor(cdp, `document.querySelector('.wheel-svg')`)
    await cdpClick(cdp, '.date-summary')
    await waitFor(cdp, `document.getElementById('entry-time')`)
    await setInputValue(cdp, '#entry-time', '21:45')
    await cdpClick(cdp, '.composer-footer button[data-variant="outline"]')
    await waitFor(cdp, `document.getElementById('entry-notes')`)
    await setInputValue(cdp, '#entry-notes', 'Saved from regression test')
    await cdpClick(cdp, '.composer-footer button[type="submit"]')
    await waitFor(cdp, `!document.querySelector('.composer-footer')`)

    // Verify entry appears immediately AND persists across full reload
    await waitFor(cdp, `document.body?.textContent?.includes('Saved from regression test')`)
    await cdp.send('Page.reload', { ignoreCache: true })
    await waitFor(cdp, `document.body?.textContent?.includes('Saved from regression test')`)
  })

  test('4. Insights native SVG BarChart, period switcher, emotion filter, tooltip, and mosaic -> open day', async () => {
    await evalJS(cdp, `location.hash = 'insights'`)
    await waitFor(cdp, `document.querySelector('.mood-chart-svg')`)

    const initial = await evalJS(cdp, `({
      bars: document.querySelectorAll('.mood-chart-bar').length,
      gridLines: document.querySelectorAll('.mood-chart-grid').length,
      mosaicTiles: document.querySelectorAll('.mosaic-tile').length,
      filledTiles: document.querySelectorAll('.mosaic-filled').length,
      summaryText: document.querySelector('.summary strong')?.textContent,
    })`)
    assert.ok(initial.bars >= 1)
    assert.equal(initial.gridLines, 6) // ticks 0,2,4,6,8,10
    assert.ok(initial.mosaicTiles === 365 || initial.mosaicTiles === 366)
    assert.ok(initial.filledTiles >= 3)
    assert.match(initial.summaryText, /Ultimi 7 giorni/)

    // Cycle periods (Month / 3 months / Year / Week)
    for (const idx of [2, 3, 4, 1]) {
      await cdpClick(cdp, `.period-control button:nth-child(${idx})`)
      await waitFor(cdp, `document.querySelector('.period-control button:nth-child(${idx})')?.getAttribute('aria-pressed') === 'true'`)
    }

    // Hover/focus a bar shows tooltip
    await evalJS(cdp, `document.querySelector('.mood-chart-hit[tabindex="0"]')?.focus()`)
    await waitFor(cdp, `document.querySelector('.mood-chart-tooltip')`)
    const tooltipVal = await evalJS(cdp, `document.querySelector('.mood-chart-tooltip-val')?.textContent`)
    assert.ok(Number(tooltipVal) > 0)

    // Filter emotion -> updates heading & keeps chart valid
    await setInputValue(cdp, '#emotion-filter', 'joy')
    await sleep(40)
    const heading = await evalJS(cdp, `.insight-panel h2` && `document.querySelector('.insight-panel h2')?.textContent`)
    assert.match(heading, /Gioia/)
    await setInputValue(cdp, '#emotion-filter', '')

    // Toggle month mosaic mode and back
    await cdpClick(cdp, '.map-tools button')
    await waitFor(cdp, `document.querySelector('.month-day')`)
    await cdpClick(cdp, '.map-tools button')
    await waitFor(cdp, `document.querySelector('.mosaic-filled')`)

    // Inspect a filled mosaic tile and click "Apri giorno" -> navigates back to #journal
    await cdpClick(cdp, '.mosaic-filled')
    await waitFor(cdp, `document.querySelector('.mosaic-footer button')`)
    await cdpClick(cdp, '.mosaic-footer button')
    await waitFor(cdp, `location.hash === '#journal'`)
  })

  test('5. Settings preset themes (no theme chunk fetched), dark mode, native layout reorder, language switch, and wipe', async () => {
    const requestedUrls = []
    const offReq = cdp.on('Network.requestWillBeSent', (p) => requestedUrls.push(p.request.url))

    await evalJS(cdp, `location.hash = 'settings'`)
    await waitFor(cdp, `document.querySelector('.theme-colors')`)

    // Click Moss preset swatch (#6c8459) -> applies exact Material 3 palette without loading theme-*.js!
    await cdpClick(cdp, '.theme-colors .color-swatch:nth-child(3)')
    await waitFor(cdp, `document.documentElement.style.getPropertyValue('--primary').trim() === '#476730'`)
    assert.equal(requestedUrls.some((u) => /\/theme-[^/]+\.js/.test(u)), false, 'Preset swatches should not load theme-*.js')
    await sleep(280)

    // Toggle dark mode -> updates .dark class and dark palette
    await cdpClick(cdp, '#dark-mode')
    await waitFor(cdp, `document.documentElement.classList.contains('dark') && document.documentElement.style.getPropertyValue('--primary').trim() === '#acd28f'`)
    const metaColor = await evalJS(cdp, `document.querySelector('meta[name="theme-color"]')?.getAttribute('content')`)
    assert.equal(metaColor, '#11140e')
    await sleep(280)

    // Custom color outside presets -> lazy-loads theme-*.js and applies dynamic palette
    await setInputValue(cdp, '#theme-color', '#2288aa')
    await waitFor(cdp, `document.documentElement.style.getPropertyValue('--primary').trim() !== '#acd28f'`)
    assert.ok(requestedUrls.some((u) => /\/theme-[^/]+\.js/.test(u)), 'Custom color should lazy-load theme-*.js')
    offReq()
    await sleep(280)

    // Native keyboard layout reorder swaps Calendar & Day entries and persists
    const orderBefore = await evalJS(cdp, `[...document.querySelectorAll('.layout-row label')].map(el => el.getAttribute('for'))`)
    assert.deepEqual(orderBefore, ['show-calendar', 'show-entries'])
    await evalJS(cdp, `document.querySelector('.layout-row .drag-handle')?.focus()`)
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'ArrowDown', code: 'ArrowDown' })
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'ArrowDown', code: 'ArrowDown' })
    await waitFor(cdp, `document.querySelector('.layout-row label')?.getAttribute('for') === 'show-entries'`)

    // Language switch it -> en (Settings heading updates; hidden Insights heading also updates)
    await setInputValue(cdp, '#language', 'en')
    await waitFor(cdp, `document.documentElement.lang === 'en'`)
    const titleEn = await evalJS(cdp, `document.querySelector('.page-heading:not(.insights-heading) h1')?.textContent`)
    assert.equal(titleEn, 'Settings')

    // Wipe all data requires exact confirmation phrase
    await cdpClick(cdp, '.danger-panel .setting-action')
    await waitFor(cdp, `document.getElementById('delete-confirmation')`)
    const disabledWrong = await evalJS(cdp, `document.querySelector('[role="alertdialog"] button[data-variant="destructive"]')?.disabled`)
    assert.equal(disabledWrong, true)
    await setInputValue(cdp, '#delete-confirmation', 'delete all data')
    await waitFor(cdp, `!document.querySelector('[role="alertdialog"] button[data-variant="destructive"]')?.disabled`)
    await cdpClick(cdp, '[role="alertdialog"] button[data-variant="destructive"]')
    await waitFor(cdp, `!document.querySelector('[role="alertdialog"]')`)

    await evalJS(cdp, `location.hash = 'journal'`)
    await waitFor(cdp, `document.querySelector('.day-empty')`)
  })

  test('6. mobile viewport (390x844): compact week toggle, PageScrollHint mounts, and Composer sheet fits cleanly', async () => {
    await evalJS(cdp, `location.hash = 'journal'`)
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 390, height: 844, deviceScaleFactor: 2, mobile: true,
    })
    await waitFor(cdp, `document.querySelector('.page-scroll-hint')`)

    const mobileChecks = await evalJS(cdp, `({
      hasPageScrollHint: Boolean(document.querySelector('.page-scroll-hint')),
      hasWeekToggle: getComputedStyle(document.querySelector('.week-toggle')).display !== 'none',
      expandedBefore: document.querySelector('.week-toggle')?.getAttribute('aria-expanded'),
    })`)
    assert.equal(mobileChecks.hasPageScrollHint, true, 'PageScrollHint should mount on mobile (<=720px)')
    assert.equal(mobileChecks.hasWeekToggle, true)

    await cdpClick(cdp, '.week-toggle')
    await waitFor(cdp, `document.querySelector('.week-toggle')?.getAttribute('aria-expanded') !== ${JSON.stringify(mobileChecks.expandedBefore)}`)

    // Open Composer on mobile and verify it leaves backdrop peeking at top and has no horizontal overflow
    await cdpClick(cdp, '.log-button')
    await waitFor(cdp, `document.querySelector('.composer-complex-panel')`)
    await sleep(550)
    const sheet = await evalJS(cdp, `(() => {
      const r = document.querySelector('.composer').getBoundingClientRect();
      return { top: r.top, width: r.width, height: r.height, overflowX: document.documentElement.scrollWidth > window.innerWidth };
    })()`)
    assert.ok(sheet.top > 80, `Mobile sheet should leave page visible above it (top=${sheet.top}px)`)
    assert.ok(sheet.width <= 390.5, `Mobile sheet should not overflow viewport width (${sheet.width}px)`)
    assert.equal(sheet.overflowX, false)

    // Zero uncaught page exceptions across the entire regression suite!
    assert.deepEqual(pageErrors, [], `Unexpected page errors: ${pageErrors.join('; ')}`)
  })
})
