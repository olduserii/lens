export type OriginKind = 'fetch' | 'XHR' | 'blob' | 'download' | 'wasm' | 'media' | 'script';

export interface TraceEvent {
  id: string;
  kind: OriginKind;
  method: string;
  targetURL: string;
  resolvedSourceURL: string;
  initiatorScript: string;
  initiatorFunction: string;
  initiatorLine: number | null;
  cdnProvider: string;
  contentType: string;
  bytes: number | null;
  status: number | null;
  redirects: string[];
  timestampMs: number;
}

export interface SiteStorageRecord {
  domain: string;
  cookiesCount: number;
  localStorageKeys: number;
  indexedDBs: string[];
  cacheEntries: number;
  approxBytes: number;
  persistent: boolean;
  lastUpdated: string;
}

export interface SimTab {
  id: string;
  title: string;
  url: string;
  isPrivate: boolean;
  isPWA: boolean;
  scenarioKey: string;
}

export interface PresetScenario {
  key: string;
  label: string;
  url: string;
  title: string;
  description: string;
  cdn: string;
  traces: TraceEvent[];
  storageSeed: Omit<SiteStorageRecord, 'persistent' | 'lastUpdated'>;
}

export const PRESET_SCENARIOS: PresetScenario[] = [
  {
    key: 'game-blob',
    label: 'WebGL игра + Blob ZIP',
    url: 'https://gamecloud.uz/play/blur',
    title: 'GameCloud · Blur WebGL',
    description: 'Загрузка WASM и .pak-архивов через fetch -> Blob -> URL.createObjectURL -> <a download>',
    cdn: 'Cloudflare',
    storageSeed: {
      domain: 'gamecloud.uz',
      cookiesCount: 6,
      localStorageKeys: 14,
      indexedDBs: ['unity-cache-v4', 'idbfs-saves'],
      cacheEntries: 42,
      approxBytes: 184_500_000,
    },
    traces: [
      {
        id: 'tr-1',
        kind: 'script',
        method: 'GET',
        targetURL: 'https://gamecloud.uz/assets/loader.8a2f.js',
        resolvedSourceURL: 'https://gamecloud.uz/assets/loader.8a2f.js',
        initiatorScript: 'https://gamecloud.uz/play/blur',
        initiatorFunction: 'documentParser',
        initiatorLine: 48,
        cdnProvider: 'Cloudflare',
        contentType: 'application/javascript',
        bytes: 284_120,
        status: 200,
        redirects: [],
        timestampMs: 112,
      },
      {
        id: 'tr-2',
        kind: 'wasm',
        method: 'WASM',
        targetURL: 'https://cdn-eu.gamecloud.uz/builds/blur-engine.wasm',
        resolvedSourceURL: 'https://cdn-eu.gamecloud.uz/builds/blur-engine.wasm',
        initiatorScript: 'https://gamecloud.uz/assets/loader.8a2f.js',
        initiatorFunction: 'instantiateEngine',
        initiatorLine: 314,
        cdnProvider: 'Cloudflare',
        contentType: 'application/wasm',
        bytes: 48_234_496,
        status: 200,
        redirects: ['https://gamecloud.uz/api/build-url -> https://cdn-eu.gamecloud.uz/builds/blur-engine.wasm'],
        timestampMs: 428,
      },
      {
        id: 'tr-3',
        kind: 'fetch',
        method: 'GET',
        targetURL: 'https://storage.b-cdn.net/blur/assets-hd-chunk01.pak',
        resolvedSourceURL: 'https://storage.b-cdn.net/blur/assets-hd-chunk01.pak',
        initiatorScript: 'https://gamecloud.uz/assets/loader.8a2f.js',
        initiatorFunction: 'fetchAssetBundle',
        initiatorLine: 592,
        cdnProvider: 'BunnyCDN',
        contentType: 'application/octet-stream',
        bytes: 312_475_648,
        status: 200,
        redirects: [],
        timestampMs: 1240,
      },
      {
        id: 'tr-4',
        kind: 'blob',
        method: 'BLOB',
        targetURL: 'blob:https://gamecloud.uz/9f4c12a0-41d1-4a7e-8c9a',
        resolvedSourceURL: 'https://storage.b-cdn.net/blur/assets-hd-chunk01.pak',
        initiatorScript: 'https://gamecloud.uz/assets/loader.8a2f.js',
        initiatorFunction: 'exportArchiveBlob',
        initiatorLine: 641,
        cdnProvider: 'BunnyCDN',
        contentType: 'application/zip',
        bytes: 312_475_648,
        status: 200,
        redirects: [],
        timestampMs: 1850,
      },
      {
        id: 'tr-5',
        kind: 'download',
        method: 'DOWNLOAD',
        targetURL: 'blob:https://gamecloud.uz/9f4c12a0-41d1-4a7e-8c9a',
        resolvedSourceURL: 'https://storage.b-cdn.net/blur/assets-hd-chunk01.pak',
        initiatorScript: 'https://gamecloud.uz/assets/loader.8a2f.js',
        initiatorFunction: 'triggerAnchorDownload',
        initiatorLine: 655,
        cdnProvider: 'BunnyCDN',
        contentType: 'blur-assets.zip',
        bytes: 312_475_648,
        status: 200,
        redirects: [],
        timestampMs: 1864,
      },
    ],
  },
  {
    key: 'telegram-pwa',
    label: 'Telegram Mini-App + Auth',
    url: 'https://app.tonkeeper.example/mini',
    title: 'Telegram Mini-App · Persistent Auth',
    description: 'Проверка сохранения JWT/cookies/LocalStorage между перезапусками и OAuth-окна Telegram',
    cdn: 'AWS CloudFront',
    storageSeed: {
      domain: 'app.tonkeeper.example',
      cookiesCount: 4,
      localStorageKeys: 9,
      indexedDBs: ['wallet-state-db'],
      cacheEntries: 18,
      approxBytes: 12_400_000,
    },
    traces: [
      {
        id: 'tg-1',
        kind: 'fetch',
        method: 'POST',
        targetURL: 'https://api.tonkeeper.example/v2/auth/telegram',
        resolvedSourceURL: 'https://api.tonkeeper.example/v2/auth/telegram',
        initiatorScript: 'https://app.tonkeeper.example/static/auth.chunk.js',
        initiatorFunction: 'verifyInitData',
        initiatorLine: 118,
        cdnProvider: 'AWS CloudFront',
        contentType: 'application/json',
        bytes: 2_048,
        status: 200,
        redirects: [],
        timestampMs: 220,
      },
      {
        id: 'tg-2',
        kind: 'XHR',
        method: 'GET',
        targetURL: 'https://d3f9.cloudfront.net/catalog/manifest.json',
        resolvedSourceURL: 'https://d3f9.cloudfront.net/catalog/manifest.json',
        initiatorScript: 'https://app.tonkeeper.example/static/main.js',
        initiatorFunction: 'loadCatalog',
        initiatorLine: 407,
        cdnProvider: 'AWS CloudFront',
        contentType: 'application/json',
        bytes: 64_120,
        status: 200,
        redirects: [],
        timestampMs: 540,
      },
    ],
  },
  {
    key: 'media-stream',
    label: 'Медиа-поток + редиректы CDN',
    url: 'https://studio.media.example/watch/409',
    title: 'Media Stream · Multi-CDN',
    description: 'Отслеживание 302-редиректов и сегментов видеопотока с edge-серверов',
    cdn: 'Fastly',
    storageSeed: {
      domain: 'studio.media.example',
      cookiesCount: 3,
      localStorageKeys: 5,
      indexedDBs: ['player-prefs'],
      cacheEntries: 11,
      approxBytes: 42_100_000,
    },
    traces: [
      {
        id: 'med-1',
        kind: 'media',
        method: 'GET',
        targetURL: 'https://studio.media.example/stream/409/master.m3u8',
        resolvedSourceURL: 'https://edge-fra.fastly.net/vod/409/master.m3u8',
        initiatorScript: 'https://studio.media.example/js/hls-core.min.js',
        initiatorFunction: 'loadSourceManifest',
        initiatorLine: 912,
        cdnProvider: 'Fastly',
        contentType: 'application/vnd.apple.mpegurl',
        bytes: 4_812,
        status: 200,
        redirects: ['302 -> https://balancer.media.example/r/409', '307 -> https://edge-fra.fastly.net/vod/409/master.m3u8'],
        timestampMs: 195,
      },
      {
        id: 'med-2',
        kind: 'fetch',
        method: 'GET',
        targetURL: 'https://edge-fra.fastly.net/vod/409/seg-001.m4s',
        resolvedSourceURL: 'https://edge-fra.fastly.net/vod/409/seg-001.m4s',
        initiatorScript: 'https://studio.media.example/js/hls-core.min.js',
        initiatorFunction: 'pumpBuffer',
        initiatorLine: 1140,
        cdnProvider: 'Fastly',
        contentType: 'video/iso.segment',
        bytes: 8_420_000,
        status: 206,
        redirects: [],
        timestampMs: 680,
      },
    ],
  },
];

export interface BottleneckRow {
  area: string;
  before: string;
  after: string;
  file: string;
}

export const BOTTLENECK_MATRIX: BottleneckRow[] = [
  {
    area: 'Хранение данных обычных вкладок',
    before: 'Принудительно .nonPersistent() (данные теряются)',
    after: 'WKWebsiteDataStore.default() + SessionStore + Приватный режим',
    file: 'Lens/Browser.swift',
  },
  {
    area: 'Сеанс PWA по умолчанию',
    before: 'PWASession.temporary по умолчанию',
    after: 'PWASession.saved + восстановление вкладок (до 24)',
    file: 'Lens/Preferences.swift',
  },
  {
    area: 'Импорт локальных файлов (HAR/PCAP/JS)',
    before: 'Жёсткий лимит 12 МБ',
    after: 'Потоковое чтение до 512 МБ',
    file: 'Lens/Documents.swift',
  },
  {
    area: 'Загрузка исходников и ресурсов',
    before: 'Лимит 5 МБ в оперативной памяти',
    after: 'Конфигурируемый бюджет до 4 ГБ (RAM-лимит + диск)',
    file: 'Lens/Documents.swift',
  },
  {
    area: 'Экспорт папок игр в ZIP',
    before: 'NSFileCoordinator (.forUploading), лимит 20 МБ',
    after: 'Потоковый ZIP64 (буфер 1 МБ, архивы от 2 ГБ до 64+ ГБ)',
    file: 'Lens/StreamingZip.swift',
  },
  {
    area: 'Квота диска и контроль памяти',
    before: 'Отсутствовал, риск OOM при больших играх',
    after: 'MemoryManager (1–128 ГБ квота + LRU + автоперезапуск WebKit)',
    file: 'Lens/MemoryManager.swift',
  },
  {
    area: 'Буфер Resource Timing / DOM / Cache',
    before: '1 500 записей, 500 API, 1.5 МБ кэша, 2.5 МБ DOM',
    after: '10 000 записей, 2 500 API, 64 МБ кэша, 16 МБ DOM',
    file: 'Lens/Capture.js',
  },
  {
    area: 'Атрибуция "откуда что качается"',
    before: 'blob: скрывал источник, currentScript часто пустой',
    after: 'SourceTracer.js + стек вызовов (файл:строка) + CDN + Blob lineage',
    file: 'Lens/Tools/SourceTracer.js',
  },
  {
    area: 'Блокировка трекеров и User-Agent',
    before: 'Только 3rd-party JS, фиксированный UA',
    after: 'Трекеры + 3rd-party + iOS Safari / Desktop / Telegram UA',
    file: 'Lens/Browser.swift',
  },
];

export interface FileDiffSummary {
  path: string;
  status: 'new' | 'upgraded';
  summary: string;
  beforeSnippet: string;
  afterSnippet: string;
}

export const FILE_DIFF_SUMMARIES: FileDiffSummary[] = [
  {
    path: 'Lens/Browser.swift',
    status: 'upgraded',
    summary: 'Убрана принудительная изоляция обычных вкладок в .nonPersistent(), добавлены SourceTracer.js, смена User-Agent, блокировка трекеров и авто-восстановление при падении WebContent.',
    beforeSnippet: `let mode = preview == nil ? PWASession.temporary : saved.pwaSession
sessionMode = mode == .fromTab && parentStore == nil ? .temporary : mode`,
    afterSnippet: `let mode: PWASession
if isPrivate {
    mode = .temporary
} else if preview == nil {
    mode = saved.persistentSiteData ? .saved : .temporary
} else {
    mode = saved.pwaSession
}`,
  },
  {
    path: 'Lens/Preferences.swift',
    status: 'upgraded',
    summary: 'Добавлены persistentSiteData, restoreTabs, storageQuotaGB (1–128 ГБ), memoryBudgetMB (256–4096 МБ), originTracing, blockTrackers и UserAgentMode.',
    beforeSnippet: `var pwaSession: PWASession {
    get { sessionMode ?? .temporary }
    set { sessionMode = newValue }
}`,
    afterSnippet: `var persistentSiteData: Bool { get { persistData ?? true } set { persistData = newValue } }
var storageQuotaGB: Int { get { min(128, max(1, quotaGB ?? 8)) } set { quotaGB = min(128, max(1, newValue)) } }
var memoryBudgetMB: Int { get { min(4096, max(256, ramBudgetMB ?? 1024)) } set { ramBudgetMB = min(4096, max(256, newValue)) } }`,
  },
  {
    path: 'Lens/MemoryManager.swift',
    status: 'new',
    summary: 'Новый модуль мониторинга физической и доступной RAM, свободного места на диске, LRU-очистки при превышении квоты в ГБ и реакции на didReceiveMemoryWarning.',
    beforeSnippet: `// Отсутствовало в v2.2`,
    afterSnippet: `func enforceDiskQuota(quotaGB: Int, activeGameID: UUID?) {
    let quotaBytes = Int64(max(1, quotaGB)) * 1_073_741_824
    ...
}`,
  },
  {
    path: 'Lens/StreamingZip.swift',
    status: 'new',
    summary: 'Потоковый упаковщик ZIP/ZIP64 с буфером чтения 1 МБ и инкрементальным CRC32 — позволяет экспортировать папки в гигабайты без переполнения RAM.',
    beforeSnippet: `NSFileCoordinator(filePresenter: nil).coordinate(readingItemAt: dir, options: .forUploading) ...`,
    afterSnippet: `try StreamingZip.archiveDirectory(GameFiles.directory(game), to: result)`,
  },
  {
    path: 'Lens/SessionStore.swift',
    status: 'new',
    summary: 'Сохранение и восстановление открытых вкладок, истории переходов и инспектор сохранённых данных сайтов (Cookies, LocalStorage, IndexedDB, ServiceWorkers) по доменам.',
    beforeSnippet: `// Вкладки хранились только в памяти SwiftUI @State`,
    afterSnippet: `func saveTabs(_ tabs: [BrowserTab], activeIndex: Int)
func refreshSiteData() async
func removeSiteData(for displayName: String) async`,
  },
  {
    path: 'Lens/Tools/SourceTracer.js',
    status: 'new',
    summary: 'Трассировка стека вызовов (скрипт:строка:колонка) для fetch/XHR/WASM/download и связь blob: URL с исходным сетевым запросом и CDN.',
    beforeSnippet: `// В v2.2 blob-загрузки отображались как "blob:" без источника`,
    afterSnippet: `blobSources.set(b, { resolvedSourceURL: rec.resolvedSourceURL, initiatorScript: initiator.script, initiatorLine: initiator.line })`,
  },
  {
    path: 'Lens/OriginGraph.swift',
    status: 'new',
    summary: 'Классификация CDN (Cloudflare, CloudFront, Fastly, Akamai, BunnyCDN, Telegram CDN), парсинг цепочек атрибуции и группировка по хосту-источнику.',
    beforeSnippet: `// Отсутствовало в v2.2`,
    afterSnippet: `static func detectCDN(headers: [AnyHashable: Any], url: URL?) -> String
static func groupBySourceHost(_ records: [OriginTraceRecord]) -> [OriginHostGroup]`,
  },
  {
    path: 'Lens/Downloads.swift',
    status: 'upgraded',
    summary: 'Интеграция квоты в ГБ, отображение реального источника Blob и CDN для каждой загрузки, а также потоковый ZIP64-экспорт.',
    beforeSnippet: `let url = try GameArchive.make(game) // NSFileCoordinator`,
    afterSnippet: `entry.resolvedBlobOrigin = await tab.resolveBlobOrigin(raw)
try StreamingZip.archiveDirectory(GameFiles.directory(game), to: result)`,
  },
  {
    path: 'Lens/Documents.swift',
    status: 'upgraded',
    summary: 'Лимит импорта увеличен с 12 МБ до 512 МБ, экспорта с 20 МБ до 2 ГБ, а загрузки исходников — с 5 МБ до настраиваемого бюджета.',
    beforeSnippet: `var remaining = 12_000_000
guard data.count <= 20_000_000`,
    afterSnippet: `static let maxLocalImportBytes = 536_870_912 // 512 MB
static let maxOutputBytes = 2_147_483_648    // 2 GB`,
  },
  {
    path: 'Lens/LensApp.swift',
    status: 'upgraded',
    summary: 'Восстановление до 24 вкладок, приватные вкладки, история, менеджер данных сайтов, ползунки квот ГБ/RAM и User-Agent в настройках.',
    beforeSnippet: `@State private var tabs: [BrowserTab] = [BrowserTab()] // макс 8 вкладок`,
    afterSnippet: `@State private var tabs: [BrowserTab] = Tabs.restoreTabs() // до 24 вкладок + SiteDataManagerView`,
  },
  {
    path: '.github/workflows/unsigned.yml',
    status: 'upgraded',
    summary: 'Включён автоматический запуск сборки IPA при push и pull_request, добавлена отмена устаревших сборок (concurrency) и автопрогон Swift-тестов перед сборкой.',
    beforeSnippet: `on:
  workflow_dispatch:`,
    afterSnippet: `on:
  push:
  pull_request:
  workflow_dispatch:`,
  },
  {
    path: 'scripts/ipa.sh',
    status: 'upgraded',
    summary: 'Добавлена проверка включения нового модуля Tools/SourceTracer.js в собранный пакет Lens.app перед упаковкой .ipa.',
    beforeSnippet: `for name in Lens Info.plist ... Tools/Traffic.js Tools/GameLog.js ...`,
    afterSnippet: `for name in Lens Info.plist ... Tools/Traffic.js Tools/SourceTracer.js Tools/GameLog.js ...`,
  },
];

export function formatBytes(bytes: number | null | undefined): string {
  if (!bytes || bytes <= 0) return '—';
  const units = ['Б', 'КБ', 'МБ', 'ГБ', 'ТБ'];
  let idx = 0;
  let val = bytes;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx += 1;
  }
  return `${val >= 100 ? val.toFixed(0) : val.toFixed(val >= 10 ? 1 : 2)} ${units[idx]}`;
}
