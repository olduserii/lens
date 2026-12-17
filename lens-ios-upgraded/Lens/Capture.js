// Body for WKWebView.callAsyncJavaScript, executed only in Lens' isolated world.
// Raised buffers (10,000 resources, 2,500 API traces, 16M DOM chars, 64MB cache budget) + Origin Tracer output.
const safeURL = (value) => {
  try {
    const u = new URL(value, location.href)
    return /^(https?|wss?):$/.test(u.protocol) ? (u.origin + u.pathname).slice(0, 2048) : u.protocol
  } catch {
    return ''
  }
}
const storage = { databases: [], caches: [], workers: [], notes: [] }
const clip = (s) => String(s || '').slice(0, 180)
const notes = []
const journal = globalThis.__lensJournal?.() ?? null
const resources = []
const from = safeURL(location.href)
const span = (start, end) => (start > 0 && end >= start ? Math.round(end - start) : null)

let traffic = null
let origins = null
if (typeof traceEnabled !== 'undefined' && traceEnabled) {
  try {
    const received = JSON.parse(trafficJSON)
    if (!Array.isArray(received.rows)) throw Error()
    traffic = received.rows.slice(0, 2500)
    if (received.limited) notes.push('Лимит журнала API — 2 500 вызовов.')
    if (Array.isArray(received.unavailable) && received.unavailable.length)
      notes.push('Недоступны API: ' + received.unavailable.slice(0, 8).map(clip).join(', '))
  } catch {
    notes.push('Журнал API недоступен. Проверьте расширения и обновите страницу.')
  }
}
if (typeof originJSON !== 'undefined' && originJSON) {
  try {
    const parsedOrigins = JSON.parse(originJSON)
    if (Array.isArray(parsedOrigins.origins)) origins = parsedOrigins.origins
  } catch {}
}

for (const e of [
  ...performance.getEntriesByType('navigation'),
  ...performance.getEntriesByType('resource'),
].slice(0, 10000)) {
  resources.push({
    url: safeURL(e.name),
    from: e.entryType === 'navigation' ? (document.referrer ? safeURL(document.referrer) : '') : from,
    source: clip(e.initiatorType || e.entryType),
    protocol: clip(e.nextHopProtocol),
    delivery: clip(e.deliveryType),
    worker: e.workerStart > 0,
    redirects: e.redirectCount || null,
    dns: span(e.domainLookupStart, e.domainLookupEnd),
    connect: span(e.connectStart, e.connectEnd),
    tls: span(e.secureConnectionStart, e.connectEnd),
    wait: span(e.requestStart, e.responseStart),
    receive: span(e.responseStart, e.responseEnd),
    encoded: e.encodedBodySize || null,
    duration: Math.round(e.duration),
    start: Math.round(e.startTime),
    status: e.responseStatus || null,
    bytes: e.decodedBodySize || null,
    transfer: e.transferSize || null,
  })
}
if (resources.length === 10000) notes.push('Показаны первые 10 000 записей WebKit.')
if (typeof networkOnly !== 'undefined' && networkOnly)
  return JSON.stringify({ resources, traffic, origins, journal, notes })

const inert = document.implementation.createHTMLDocument('')
const root = inert.importNode(document.documentElement, true)
root.querySelectorAll('[data-lens-ui]').forEach((node) => node.remove())
for (const n of root.querySelectorAll("input,textarea,option,meta[name*='token' i],iframe")) {
  for (const a of ['value', 'checked', 'selected', 'content', 'srcdoc']) n.removeAttribute(a)
  if (n.localName === 'textarea') n.textContent = ''
}
const raw = root.outerHTML
const maxDOM = 16000000
if (typeof onlyHTML !== 'undefined' && onlyHTML) return raw.length > maxDOM ? '' : raw
const html = raw.slice(0, maxDOM)
if (raw.length > html.length) notes.push('DOM обрезан до 16 млн символов.')

const cached = []
let budget = 64000000 // 64 MB Cache Storage read budget

async function inspectDB(d) {
  const item = { name: clip(d.name), version: d.version, stores: [], schema: [] }
  storage.databases.push(item)
  if (typeof d.name !== 'string') return
  await new Promise((resolve) => {
    let expired = false
    const finish = () => {
      expired = true
      clearTimeout(timer)
      resolve()
    }
    const timer = setTimeout(() => {
      storage.notes.push('Для части баз истекло время чтения схемы.')
      finish()
    }, 1000)
    const request = indexedDB.open(d.name)
    request.onupgradeneeded = () => request.transaction.abort()
    request.onerror = finish
    request.onsuccess = () => {
      const db = request.result
      try {
        const names = Array.from(db.objectStoreNames).slice(0, 100)
        if (expired || !names.length) {
          finish()
          return
        }
        item.stores = names.map(clip)
        const tx = db.transaction(names, 'readonly')
        tx.oncomplete = finish
        tx.onabort = finish
        for (const name of names) {
          const objectStore = tx.objectStore(name)
          const indices = Array.from(objectStore.indexNames).slice(0, 20).map(clip)
          const meta = { name: clip(name), indices, count: null, autoIncrement: objectStore.autoIncrement }
          item.schema.push(meta)
          const count = objectStore.count()
          count.onsuccess = () => {
            if (!expired) meta.count = count.result
          }
        }
      } catch {
        finish()
      } finally {
        db.close()
      }
    }
  })
}

async function inspectCache(name) {
  const cache = await caches.open(name)
  const keys = await cache.keys()
  const item = { name: clip(name), total: keys.length, urls: [] }
  storage.caches.push(item)
  for (const key of keys.slice(0, 250)) {
    const url = safeURL(key.url)
    item.urls.push(url)
    if (
      !includeCache ||
      budget <= 0 ||
      cached.length >= 60 ||
      new URL(key.url).origin !== location.origin ||
      !/\.(?:m?js|css|html?|json|wasm)$/i.test(new URL(key.url).pathname)
    )
      continue
    const response = await cache.match(key)
    if (
      !response?.ok ||
      !response.body ||
      !/(?:javascript|text\/css|text\/html|json)/i.test(response.headers.get('content-type') || '')
    )
      continue
    const reader = response.body.getReader()
    const decoder = new TextDecoder()
    let text = '',
      size = 0,
      done = false
    try {
      while (size <= Math.min(budget, 4000000)) {
        const chunk = await reader.read()
        if (chunk.done) {
          done = true
          break
        }
        size += chunk.value.length
        if (size <= Math.min(budget, 4000000)) text += decoder.decode(chunk.value, { stream: true })
      }
    } finally {
      if (!done) reader.cancel().catch(() => {})
    }
    if (done) {
      budget -= size
      cached.push({ url, name: url.split('/').pop(), text: text + decoder.decode(), role: 'cache' })
    } else storage.notes.push('Крупный объект кэша (>4 МБ) пропущен.')
  }
}

async function guarded(label, work) {
  try {
    await work()
  } catch {
    storage.notes.push(label + ' недоступно в этой вкладке.')
  }
}

const tasks =
  typeof quickCode !== 'undefined' && quickCode
    ? []
    : [
        guarded('IndexedDB', async () => {
          const databases = await indexedDB.databases()
          for (const d of databases.slice(0, 60)) await inspectDB(d)
        }),
        guarded('Cache Storage', async () => {
          for (const name of (await caches.keys()).slice(0, 32)) await inspectCache(name)
        }),
        guarded('Service Worker', async () => {
          for (const reg of (await navigator.serviceWorker.getRegistrations()).slice(0, 50))
            storage.workers.push({
              scope: safeURL(reg.scope),
              script: safeURL(reg.active?.scriptURL || reg.scope),
            })
        }),
      ]

if (
  await Promise.race([
    Promise.all(tasks).then(() => false),
    new Promise((r) => setTimeout(() => r(true), 5000)),
  ])
)
  storage.notes.push('Лимит ожидания 5 с. Данные хранилищ могут быть неполными.')

return JSON.stringify({
  kind: 'snapshot',
  url: safeURL(location.href),
  html,
  resources,
  traffic,
  origins,
  journal,
  storage: tasks.length ? storage : null,
  cached,
  notes,
})
