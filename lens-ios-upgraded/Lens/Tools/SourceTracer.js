// Document-start Origin & Download Attribution Tracer for Lens iOS.
// Tracks WHERE every download, blob, WASM module, media asset, and fetch/XHR originated
// (including JS stack frames: script URL, function name, line:column, and Blob -> upstream URL lineage).
;(() => {
  if (globalThis.__lensOriginTrace) return

  const MAX_RECORDS = 2500
  const records = []
  const blobSources = new Map()      // Weak/string map: blob Object -> origin meta
  const objectUrlSources = new Map() // blob:https://... -> origin meta
  const xhrMeta = new WeakMap()

  const now = () => Math.round(performance.now())

  function cleanURL(raw) {
    if (!raw) return ''
    try {
      if (raw instanceof Request) raw = raw.url
      const u = new URL(String(raw), document.baseURI)
      if (u.protocol === 'blob:' || u.protocol === 'data:') return String(raw).slice(0, 300)
      return /^https?|wss?:$/i.test(u.protocol) ? (u.origin + u.pathname).slice(0, 1200) : u.protocol
    } catch {
      return String(raw).slice(0, 300)
    }
  }

  function parseStack(stackStr) {
    const fallback = { script: cleanURL(location.href), fn: 'inline', line: null, col: null }
    if (!stackStr) return fallback
    const lines = String(stackStr).split('\n')
    for (const rawLine of lines) {
      const line = rawLine.trim()
      if (!line || line.includes('__lens') || line.includes('SourceTracer')) continue
      // Safari / WebKit format: fn@https://host/app.js:12:45 or https://host/app.js:12:45
      const webkitMatch = line.match(/^(?:([^@]*)@)?(https?:\/\/[^\s)]+):(\d+):(\d+)$/)
      if (webkitMatch) {
        return {
          script: cleanURL(webkitMatch[2]),
          fn: (webkitMatch[1] || 'anonymous').slice(0, 80),
          line: Number(webkitMatch[3]) || null,
          col: Number(webkitMatch[4]) || null,
        }
      }
      // Chrome / V8 format fallback
      const v8Match = line.match(/at\s+(?:([^\s(]+)\s+\()?(https?:\/\/[^\s)]+):(\d+):(\d+)\)?/)
      if (v8Match) {
        return {
          script: cleanURL(v8Match[2]),
          fn: (v8Match[1] || 'anonymous').slice(0, 80),
          line: Number(v8Match[3]) || null,
          col: Number(v8Match[4]) || null,
        }
      }
    }
    return fallback
  }

  function captureInitiator() {
    try {
      return parseStack(new Error().stack)
    } catch {
      return { script: '', fn: '', line: null, col: null }
    }
  }

  function detectCDNFromHeaders(headers) {
    if (!headers || typeof headers.get !== 'function') return ''
    if (headers.get('cf-ray') || (headers.get('server') || '').toLowerCase().includes('cloudflare')) return 'Cloudflare'
    if (headers.get('x-amz-cf-id') || headers.get('x-amz-cf-pop')) return 'AWS CloudFront'
    if (headers.get('x-fastly-request-id') || (headers.get('x-served-by') || '').includes('cache')) return 'Fastly'
    if (headers.get('x-akamai-transformed')) return 'Akamai'
    if (headers.get('x-goog-generation')) return 'Google Cloud CDN'
    return headers.get('server') ? 'Origin (' + headers.get('server').slice(0, 24) + ')' : ''
  }

  function pushRecord(entry) {
    if (records.length >= MAX_RECORDS) records.shift()
    const id = 'orig-' + records.length + '-' + entry.timestamp + '-' + Math.random().toString(36).slice(2, 7)
    records.push({ id, ...entry })
    return records[records.length - 1]
  }

  // 1. Wrap fetch to record origin + stack + headers + Response.blob() lineage
  if (typeof window.fetch === 'function') {
    const nativeFetch = window.fetch
    window.fetch = function (input, init) {
      const initiator = captureInitiator()
      const method = (init && init.method) || (input instanceof Request ? input.method : 'GET')
      const reqURL = cleanURL(input)
      const rec = pushRecord({
        kind: 'fetch',
        targetURL: reqURL,
        resolvedSourceURL: reqURL,
        initiatorScript: initiator.script,
        initiatorFunction: initiator.fn,
        initiatorLine: initiator.line,
        initiatorColumn: initiator.col,
        pageURL: cleanURL(location.href),
        method: String(method).toUpperCase().slice(0, 12),
        contentType: '',
        cdnProvider: '',
        serverHeader: '',
        redirectChain: [],
        bytes: null,
        status: null,
        timestamp: now(),
      })

      return nativeFetch.apply(this, arguments).then((res) => {
        try {
          rec.status = res.status
          rec.contentType = (res.headers.get('content-type') || '').slice(0, 80)
          rec.serverHeader = (res.headers.get('server') || '').slice(0, 60)
          rec.cdnProvider = detectCDNFromHeaders(res.headers)
          const len = Number(res.headers.get('content-length'))
          if (len > 0) rec.bytes = len
          const finalURL = cleanURL(res.url)
          if (finalURL && finalURL !== reqURL) {
            rec.redirectChain.push(finalURL)
            rec.resolvedSourceURL = finalURL
          }
          // Track Response -> Blob / ArrayBuffer lineage
          const origBlob = res.blob.bind(res)
          res.blob = function () {
            return origBlob().then((b) => {
              blobSources.set(b, {
                resolvedSourceURL: rec.resolvedSourceURL || reqURL,
                initiatorScript: initiator.script,
                initiatorFunction: initiator.fn,
                initiatorLine: initiator.line,
                cdnProvider: rec.cdnProvider,
                contentType: rec.contentType,
                bytes: b.size || rec.bytes,
              })
              return b
            })
          }
        } catch {}
        return res
      })
    }
  }

  // 2. Wrap XMLHttpRequest
  const origXHROpen = XMLHttpRequest.prototype.open
  const origXHRSend = XMLHttpRequest.prototype.send
  XMLHttpRequest.prototype.open = function (method, url) {
    xhrMeta.set(this, { method: String(method || 'GET').toUpperCase(), url: cleanURL(url), initiator: captureInitiator() })
    return origXHROpen.apply(this, arguments)
  }
  XMLHttpRequest.prototype.send = function () {
    const meta = xhrMeta.get(this)
    if (meta) {
      const rec = pushRecord({
        kind: 'XHR',
        targetURL: meta.url,
        resolvedSourceURL: meta.url,
        initiatorScript: meta.initiator.script,
        initiatorFunction: meta.initiator.fn,
        initiatorLine: meta.initiator.line,
        initiatorColumn: meta.initiator.col,
        pageURL: cleanURL(location.href),
        method: meta.method.slice(0, 12),
        contentType: '',
        cdnProvider: '',
        serverHeader: '',
        redirectChain: [],
        bytes: null,
        status: null,
        timestamp: now(),
      })
      this.addEventListener('loadend', () => {
        try {
          rec.status = this.status || null
          rec.contentType = (this.getResponseHeader('content-type') || '').slice(0, 80)
          rec.serverHeader = (this.getResponseHeader('server') || '').slice(0, 60)
          const len = Number(this.getResponseHeader('content-length'))
          if (len > 0) rec.bytes = len
          const finalURL = cleanURL(this.responseURL)
          if (finalURL && finalURL !== meta.url) {
            rec.redirectChain.push(finalURL)
            rec.resolvedSourceURL = finalURL
          }
          if (this.response instanceof Blob) {
            blobSources.set(this.response, {
              resolvedSourceURL: rec.resolvedSourceURL,
              initiatorScript: meta.initiator.script,
              initiatorFunction: meta.initiator.fn,
              initiatorLine: meta.initiator.line,
              cdnProvider: rec.cdnProvider,
              contentType: rec.contentType,
              bytes: this.response.size,
            })
          }
        } catch {}
      }, { once: true })
    }
    return origXHRSend.apply(this, arguments)
  }

  // 3. Track URL.createObjectURL -> Blob attribution & <a download> triggers
  if (typeof URL.createObjectURL === 'function') {
    const origCreate = URL.createObjectURL
    URL.createObjectURL = function (obj) {
      const url = origCreate.apply(this, arguments)
      const initiator = captureInitiator()
      const parent = blobSources.get(obj)
      const meta = {
        resolvedSourceURL: parent?.resolvedSourceURL || '',
        initiatorScript: parent?.initiatorScript || initiator.script,
        initiatorFunction: parent?.initiatorFunction || initiator.fn,
        initiatorLine: parent?.initiatorLine || initiator.line,
        cdnProvider: parent?.cdnProvider || '',
        contentType: (obj && obj.type) || parent?.contentType || '',
        bytes: (obj && obj.size) || parent?.bytes || null,
      }
      objectUrlSources.set(url, meta)
      pushRecord({
        kind: 'blob',
        targetURL: url,
        resolvedSourceURL: meta.resolvedSourceURL,
        initiatorScript: meta.initiatorScript,
        initiatorFunction: meta.initiatorFunction,
        initiatorLine: meta.initiatorLine,
        initiatorColumn: initiator.col,
        pageURL: cleanURL(location.href),
        method: 'BLOB',
        contentType: meta.contentType,
        cdnProvider: meta.cdnProvider,
        serverHeader: '',
        redirectChain: [],
        bytes: meta.bytes,
        status: null,
        timestamp: now(),
      })
      return url
    }
  }

  // 4. Track <a download>.click() triggers so we know which script/URL triggered a WKDownload
  const origAnchorClick = HTMLAnchorElement.prototype.click
  HTMLAnchorElement.prototype.click = function () {
    try {
      if (this.hasAttribute('download') || (this.href && this.href.startsWith('blob:'))) {
        const initiator = captureInitiator()
        const href = String(this.href || '')
        const blobMeta = objectUrlSources.get(href)
        pushRecord({
          kind: 'download',
          targetURL: cleanURL(href),
          resolvedSourceURL: blobMeta?.resolvedSourceURL || cleanURL(href),
          initiatorScript: blobMeta?.initiatorScript || initiator.script,
          initiatorFunction: blobMeta?.initiatorFunction || initiator.fn,
          initiatorLine: blobMeta?.initiatorLine || initiator.line,
          initiatorColumn: initiator.col,
          pageURL: cleanURL(location.href),
          method: 'DOWNLOAD',
          contentType: blobMeta?.contentType || this.getAttribute('download') || '',
          cdnProvider: blobMeta?.cdnProvider || '',
          serverHeader: '',
          redirectChain: [],
          bytes: blobMeta?.bytes || null,
          status: null,
          timestamp: now(),
        })
      }
    } catch {}
    return origAnchorClick.apply(this, arguments)
  }

  // 5. Track WebAssembly.instantiateStreaming so game engines reveal where .wasm comes from
  if (typeof WebAssembly !== 'undefined' && typeof WebAssembly.instantiateStreaming === 'function') {
    const origWasm = WebAssembly.instantiateStreaming
    WebAssembly.instantiateStreaming = function (sourcePromise) {
      const initiator = captureInitiator()
      Promise.resolve(sourcePromise).then((res) => {
        if (res && res.url) {
          pushRecord({
            kind: 'wasm',
            targetURL: cleanURL(res.url),
            resolvedSourceURL: cleanURL(res.url),
            initiatorScript: initiator.script,
            initiatorFunction: initiator.fn,
            initiatorLine: initiator.line,
            initiatorColumn: initiator.col,
            pageURL: cleanURL(location.href),
            method: 'WASM',
            contentType: 'application/wasm',
            cdnProvider: detectCDNFromHeaders(res.headers),
            serverHeader: '',
            redirectChain: [],
            bytes: Number(res.headers?.get('content-length')) || null,
            status: res.status || null,
            timestamp: now(),
          })
        }
      }).catch(() => {})
      return origWasm.apply(this, arguments)
    }
  }

  Object.defineProperty(globalThis, '__lensOriginTrace', {
    value: () => JSON.stringify({ origins: records.slice(-1500), blobCount: objectUrlSources.size }),
  })
  Object.defineProperty(globalThis, '__lensResolveBlobOrigin', {
    value: (blobURL) => JSON.stringify(objectUrlSources.get(blobURL) || null),
  })
})()
