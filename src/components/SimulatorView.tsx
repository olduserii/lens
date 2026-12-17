import React, { useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Database,
  Download,
  EyeOff,
  Globe,
  HardDrive,
  Plus,
  RotateCcw,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import {
  formatBytes,
  PRESET_SCENARIOS,
  type SimTab,
  type SiteStorageRecord,
  type TraceEvent,
} from '../data/lensSpec';

interface SimulatorViewProps {
  tabs: SimTab[];
  activeTabId: string;
  onSelectTab: (id: string) => void;
  onAddTab: (isPrivate: boolean) => void;
  onCloseTab: (id: string) => void;
  onNavigateTab: (id: string, url: string, title: string, scenarioKey: string) => void;
  persistentEnabled: boolean;
  onTogglePersistent: (next: boolean) => void;
  storageQuotaGB: number;
  siteRecords: SiteStorageRecord[];
  onRecordSiteData: (record: SiteStorageRecord) => void;
  onRemoveSiteDomain: (domain: string) => void;
  onSimulateAppRestart: () => void;
  traces: TraceEvent[];
  onAppendTrace: (trace: TraceEvent) => void;
  onOpenOriginTab: () => void;
}

interface LiveInspectResult {
  requestedUrl: string;
  finalUrl: string;
  status: number;
  title: string;
  contentType: string;
  contentLength: number | null;
  cdnProvider: string;
  headers: Record<string, string>;
  redirects: Array<{ url: string; status: number; location: string; server: string; cdn: string }>;
  assets: Array<{ kind: string; url: string; host: string; sameOrigin: boolean }>;
}

export const SimulatorView: React.FC<SimulatorViewProps> = ({
  tabs,
  activeTabId,
  onSelectTab,
  onAddTab,
  onCloseTab,
  onNavigateTab,
  persistentEnabled,
  onTogglePersistent,
  storageQuotaGB,
  siteRecords,
  onRecordSiteData,
  onRemoveSiteDomain,
  onSimulateAppRestart,
  traces,
  onAppendTrace,
  onOpenOriginTab,
}) => {
  const activeTab = tabs.find((t) => t.id === activeTabId) ?? tabs[0];
  const [addressInput, setAddressInput] = useState(activeTab.url);
  const [inspectorPanel, setInspectorPanel] = useState<'origins' | 'storage' | 'downloads'>('origins');
  const [loadingLive, setLoadingLive] = useState(false);
  const [liveError, setLiveError] = useState<string | null>(null);
  const [liveResult, setLiveResult] = useState<LiveInspectResult | null>(null);
  const [restartBanner, setRestartBanner] = useState<string | null>(null);

  const activeScenario = PRESET_SCENARIOS.find((s) => s.key === activeTab.scenarioKey) ?? PRESET_SCENARIOS[0];
  const currentHost = (() => {
    try {
      return new URL(activeTab.url).host;
    } catch {
      return 'gamecloud.uz';
    }
  })();

  const handleLoadUrl = async (rawUrl: string) => {
    const trimmed = rawUrl.trim();
    if (!trimmed) return;
    setAddressInput(trimmed);

    const matchedPreset = PRESET_SCENARIOS.find((s) => s.url === trimmed);
    if (matchedPreset) {
      setLiveResult(null);
      setLiveError(null);
      onNavigateTab(activeTab.id, matchedPreset.url, matchedPreset.title, matchedPreset.key);
      if (!activeTab.isPrivate && persistentEnabled) {
        onRecordSiteData({
          ...matchedPreset.storageSeed,
          persistent: true,
          lastUpdated: new Date().toLocaleTimeString('ru-RU'),
        });
      }
      return;
    }

    setLoadingLive(true);
    setLiveError(null);
    try {
      const res = await fetch('/api/inspect-url', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: trimmed }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Не удалось загрузить адрес');
      }
      const typed = data as LiveInspectResult;
      setLiveResult(typed);
      setAddressInput(typed.finalUrl);
      onNavigateTab(activeTab.id, typed.finalUrl, typed.title, 'live');

      const redirectStrings = typed.redirects.map((r) => `${r.status} -> ${r.location}`);
      const pageHost = new URL(typed.finalUrl).host;

      onAppendTrace({
        id: `live-doc-${Date.now()}`,
        kind: 'fetch',
        method: 'GET',
        targetURL: typed.requestedUrl,
        resolvedSourceURL: typed.finalUrl,
        initiatorScript: typed.finalUrl,
        initiatorFunction: 'WKWebView.load',
        initiatorLine: 1,
        cdnProvider: typed.cdnProvider,
        contentType: typed.contentType,
        bytes: typed.contentLength,
        status: typed.status,
        redirects: redirectStrings,
        timestampMs: Math.round(performance.now()),
      });

      typed.assets.slice(0, 14).forEach((asset, idx) => {
        onAppendTrace({
          id: `live-asset-${Date.now()}-${idx}`,
          kind:
            asset.kind === 'media'
              ? 'media'
              : asset.kind === 'script'
                ? 'script'
                : 'fetch',
          method: 'GET',
          targetURL: asset.url,
          resolvedSourceURL: asset.url,
          initiatorScript: typed.finalUrl,
          initiatorFunction: `<${asset.kind}>`,
          initiatorLine: idx + 12,
          cdnProvider: asset.sameOrigin ? typed.cdnProvider : asset.host,
          contentType: asset.kind,
          bytes: null,
          status: 200,
          redirects: [],
          timestampMs: Math.round(performance.now()) + idx * 15,
        });
      });

      if (!activeTab.isPrivate && persistentEnabled) {
        onRecordSiteData({
          domain: pageHost,
          cookiesCount: typed.headers['set-cookie'] ? 2 : 1,
          localStorageKeys: 4,
          indexedDBs: ['site-cache'],
          cacheEntries: Math.min(20, typed.assets.length),
          approxBytes: (typed.contentLength || 120_000) + typed.assets.length * 48_000,
          persistent: true,
          lastUpdated: new Date().toLocaleTimeString('ru-RU'),
        });
      }
    } catch (err) {
      setLiveError(err instanceof Error ? err.message : 'Сетевая ошибка');
    } finally {
      setLoadingLive(false);
    }
  };

  const triggerSimulatedBlobDownload = () => {
    const cdnHosts = [
      { host: 'cdn-edge-02.b-cdn.net', cdn: 'BunnyCDN', file: 'level-pack-hd.pak', bytes: 268_435_456 },
      { host: 'd111111abcdef8.cloudfront.net', cdn: 'AWS CloudFront', file: 'game-runtime.wasm', bytes: 42_991_616 },
    ];
    const pick = cdnHosts[traces.length % cdnHosts.length];
    const upstream = `https://${pick.host}/assets/${pick.file}`;
    const blobUrl = `blob:https://${currentHost}/${crypto.randomUUID().slice(0, 12)}`;

    onAppendTrace({
      id: `sim-fetch-${Date.now()}`,
      kind: 'fetch',
      method: 'GET',
      targetURL: upstream,
      resolvedSourceURL: upstream,
      initiatorScript: `https://${currentHost}/assets/bundle.main.js`,
      initiatorFunction: 'downloadChunkedArchive',
      initiatorLine: 418,
      cdnProvider: pick.cdn,
      contentType: 'application/octet-stream',
      bytes: pick.bytes,
      status: 200,
      redirects: [`302 -> ${upstream}`],
      timestampMs: Math.round(performance.now()),
    });

    onAppendTrace({
      id: `sim-blob-${Date.now() + 1}`,
      kind: 'blob',
      method: 'BLOB',
      targetURL: blobUrl,
      resolvedSourceURL: upstream,
      initiatorScript: `https://${currentHost}/assets/bundle.main.js`,
      initiatorFunction: 'URL.createObjectURL',
      initiatorLine: 426,
      cdnProvider: pick.cdn,
      contentType: 'application/octet-stream',
      bytes: pick.bytes,
      status: 200,
      redirects: [],
      timestampMs: Math.round(performance.now()) + 12,
    });

    onAppendTrace({
      id: `sim-dl-${Date.now() + 2}`,
      kind: 'download',
      method: 'DOWNLOAD',
      targetURL: blobUrl,
      resolvedSourceURL: upstream,
      initiatorScript: `https://${currentHost}/assets/bundle.main.js`,
      initiatorFunction: 'anchor.click()',
      initiatorLine: 431,
      cdnProvider: pick.cdn,
      contentType: pick.file,
      bytes: pick.bytes,
      status: 200,
      redirects: [],
      timestampMs: Math.round(performance.now()) + 20,
    });
  };

  const triggerSaveSiteAuth = () => {
    if (activeTab.isPrivate || !persistentEnabled) {
      setRestartBanner(
        activeTab.isPrivate
          ? 'Вкладка приватная (.nonPersistent): данные очистятся при закрытии.'
          : 'Сохранение отключено: данные не записываются в WKWebsiteDataStore.default().',
      );
      return;
    }
    onRecordSiteData({
      domain: currentHost,
      cookiesCount: 5,
      localStorageKeys: 12,
      indexedDBs: ['auth-session-db', 'game-saves'],
      cacheEntries: 28,
      approxBytes: 94_371_840,
      persistent: true,
      lastUpdated: new Date().toLocaleTimeString('ru-RU'),
    });
    setRestartBanner(`Сеанс для ${currentHost} записан в WKWebsiteDataStore.default().`);
  };

  const handleRestartSimulation = () => {
    onSimulateAppRestart();
    setRestartBanner(
      persistentEnabled
        ? 'Перезапуск выполнен: обычные вкладки и данные сайтов восстановлены, приватные вкладки очищены.'
        : 'Перезапуск выполнен: сохранение отключено, все данные сайтов потеряны.',
    );
  };

  const activeStorage = siteRecords.find((r) => r.domain === currentHost);
  const downloadTraces = traces.filter((t) => t.kind === 'download' || t.kind === 'blob');

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
      {/* Left: iOS Lens Browser Device Frame */}
      <div className="xl:col-span-5 bg-[#121821] border border-white/10 rounded-2xl p-4">
        <div className="flex items-center justify-between gap-3 pb-3 mb-3 border-b border-white/8">
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <span className="font-medium text-slate-200">iOS 18.4 · WKWebView</span>
            <span aria-hidden="true">·</span>
            <span>{activeTab.isPrivate ? 'nonPersistent()' : persistentEnabled ? 'WKWebsiteDataStore.default()' : 'nonPersistent()'}</span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onAddTab(false)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-white/6 hover:bg-white/10 text-slate-200 transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              Вкладка
            </button>
            <button
              type="button"
              onClick={() => onAddTab(true)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-white/6 hover:bg-white/10 text-amber-300 transition-colors whitespace-nowrap shrink-0"
            >
              <EyeOff className="w-3.5 h-3.5" />
              Приватная
            </button>
          </div>
        </div>

        {/* Open Tabs Strip */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-2 mb-3">
          {tabs.map((t) => {
            const isActive = t.id === activeTab.id;
            return (
              <div
                key={t.id}
                className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs shrink-0 transition-colors ${
                  isActive
                    ? 'bg-[#5EF0C2]/12 border-[#5EF0C2]/40 text-[#5EF0C2]'
                    : 'bg-[#0B0F14] border-white/8 text-slate-400 hover:text-slate-200'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    onSelectTab(t.id);
                    setAddressInput(t.url);
                  }}
                  className="flex items-center gap-1.5 max-w-[140px] truncate"
                >
                  {t.isPrivate ? <EyeOff className="w-3 h-3 shrink-0 text-amber-400" /> : <Globe className="w-3 h-3 shrink-0" />}
                  <span className="truncate">{t.title}</span>
                </button>
                {tabs.length > 1 && (
                  <button
                    type="button"
                    onClick={() => onCloseTab(t.id)}
                    aria-label="Закрыть вкладку"
                    className="p-0.5 hover:text-white"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>
            );
          })}
        </div>

        {/* Phone Screen */}
        <div className="bg-[#0B0F14] border border-white/12 rounded-2xl overflow-hidden">
          {/* Address Bar */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleLoadUrl(addressInput);
            }}
            className="flex items-center gap-2 p-2.5 border-b border-white/8 bg-[#0E131B]"
          >
            <span className="text-xs font-mono text-slate-400 pl-1">
              {activeTab.isPrivate ? 'PRIV' : 'HTTPS'}
            </span>
            <input
              type="text"
              value={addressInput}
              onChange={(e) => setAddressInput(e.target.value)}
              placeholder="Введите URL сайта (например https://example.com)..."
              className="flex-1 min-w-0 bg-[#121821] border border-white/10 rounded-lg px-3 py-1.5 text-xs font-mono text-slate-100 focus:outline-none focus:border-[#5EF0C2]"
            />
            <button
              type="submit"
              disabled={loadingLive}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#5EF0C2] text-[#0B0F14] hover:bg-[#49dcb0] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              {loadingLive ? 'Запрос…' : 'Открыть'}
            </button>
          </form>

          {/* Preset Quick Launchers */}
          <div className="flex items-center gap-1.5 px-2.5 py-2 border-b border-white/8 overflow-x-auto bg-[#0B0F14]">
            {PRESET_SCENARIOS.map((preset) => (
              <button
                key={preset.key}
                type="button"
                onClick={() => handleLoadUrl(preset.url)}
                className={`px-2.5 py-1 rounded-md text-xs transition-colors whitespace-nowrap shrink-0 ${
                  activeTab.url === preset.url
                    ? 'bg-white/12 text-white font-medium'
                    : 'text-slate-400 hover:text-slate-200 hover:bg-white/6'
                }`}
              >
                {preset.label}
              </button>
            ))}
          </div>

          {/* Viewport Body */}
          <div className="p-4 min-h-[340px] flex flex-col justify-between gap-4">
            {liveError && (
              <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-300">
                {liveError}
              </div>
            )}

            {liveResult ? (
              <div className="space-y-3">
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>HTTP {liveResult.status} · {liveResult.cdnProvider}</span>
                  <span className="font-mono tabular-nums">{liveResult.assets.length} ресурсов</span>
                </div>
                <h3 className="text-base font-semibold text-white truncate">{liveResult.title}</h3>
                <p className="text-xs font-mono text-slate-400 break-all">{liveResult.finalUrl}</p>

                {liveResult.redirects.length > 0 && (
                  <div className="p-2.5 rounded-xl bg-[#121821] border border-white/8 space-y-1">
                    <div className="text-xs font-medium text-amber-300">Цепочка перенаправлений ({liveResult.redirects.length})</div>
                    {liveResult.redirects.map((hop, i) => (
                      <div key={i} className="text-[11px] font-mono text-slate-300 break-all">
                        {hop.status} · {hop.url} → {hop.location}
                      </div>
                    ))}
                  </div>
                )}

                <div className="p-2.5 rounded-xl bg-[#121821] border border-white/8 space-y-1.5">
                  <div className="text-xs font-medium text-slate-300">Заголовки ответа и CDN</div>
                  <div className="grid grid-cols-1 gap-1 text-[11px] font-mono">
                    {Object.entries(liveResult.headers).slice(0, 6).map(([k, v]) => (
                      <div key={k} className="flex justify-between gap-3">
                        <span className="text-slate-500 shrink-0">{k}</span>
                        <span className="text-slate-200 truncate">{v}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>{activeScenario.cdn} · Лимит {storageQuotaGB} ГБ</span>
                  <span>{activeTab.isPrivate ? 'Изолировано' : 'Данные сохраняются'}</span>
                </div>
                <h3 className="text-lg font-semibold text-white">{activeScenario.title}</h3>
                <p className="text-sm text-slate-400 leading-relaxed">{activeScenario.description}</p>

                <div className="grid grid-cols-2 gap-2 pt-2 text-xs">
                  <div className="p-3 rounded-xl bg-[#121821] border border-white/8">
                    <div className="text-slate-400 mb-1">Сохранённые данные</div>
                    <div className="font-mono tabular-nums text-white font-medium">
                      {activeStorage ? formatBytes(activeStorage.approxBytes) : '0 Б (не сохранено)'}
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-[#121821] border border-white/8">
                    <div className="text-slate-400 mb-1">Отслежено источников</div>
                    <div className="font-mono tabular-nums text-[#5EF0C2] font-medium">
                      {traces.length} вызовов
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Simulated Interactive Actions inside WKWebView */}
            <div className="space-y-2 pt-2 border-t border-white/8">
              <div className="text-xs text-slate-400">Действия на странице (тест фиксов Lens 2.3)</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={triggerSimulatedBlobDownload}
                  className="flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl text-xs font-semibold bg-[#5EF0C2] text-[#0B0F14] hover:bg-[#49dcb0] transition-colors whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5 shrink-0" />
                  Скачать Blob-архив
                </button>
                <button
                  type="button"
                  onClick={triggerSaveSiteAuth}
                  className="flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl text-xs font-medium bg-white/8 hover:bg-white/12 text-slate-100 transition-colors whitespace-nowrap"
                >
                  <Database className="w-3.5 h-3.5 shrink-0" />
                  Записать Cookies / IDB
                </button>
              </div>
            </div>
          </div>

          {/* Bottom Lens Toolbar */}
          <div className="grid grid-cols-4 border-t border-white/8 bg-[#0E131B] text-[11px] text-slate-400">
            <button
              type="button"
              onClick={() => setInspectorPanel('origins')}
              className={`py-2.5 text-center transition-colors ${inspectorPanel === 'origins' ? 'text-[#5EF0C2] font-medium' : 'hover:text-white'}`}
            >
              Источники
            </button>
            <button
              type="button"
              onClick={() => setInspectorPanel('storage')}
              className={`py-2.5 text-center transition-colors ${inspectorPanel === 'storage' ? 'text-[#5EF0C2] font-medium' : 'hover:text-white'}`}
            >
              Данные
            </button>
            <button
              type="button"
              onClick={() => setInspectorPanel('downloads')}
              className={`py-2.5 text-center transition-colors ${inspectorPanel === 'downloads' ? 'text-[#5EF0C2] font-medium' : 'hover:text-white'}`}
            >
              ZIP64
            </button>
            <button
              type="button"
              onClick={handleRestartSimulation}
              className="py-2.5 text-center hover:text-white transition-colors"
            >
              Рестарт
            </button>
          </div>
        </div>
      </div>

      {/* Right: Live Inspector Console */}
      <div className="xl:col-span-7 space-y-4">
        {/* Persistence + Restart Control Strip */}
        <div className="bg-[#121821] border border-white/10 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-sm font-medium text-white">
              <ShieldCheck className="w-4 h-4 text-[#5EF0C2]" />
              <span>Постоянное хранилище сайтов (WKWebsiteDataStore.default)</span>
            </div>
            <p className="text-xs text-slate-400">
              {persistentEnabled
                ? 'Включено: cookies, LocalStorage, IndexedDB и вкладки сохраняются между перезапусками.'
                : 'Выключено (как в v2.2): данные сайтов очищаются при каждом закрытии.'}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onTogglePersistent(!persistentEnabled)}
              className={`px-3 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                persistentEnabled
                  ? 'bg-[#5EF0C2]/15 text-[#5EF0C2] border border-[#5EF0C2]/40'
                  : 'bg-white/8 text-slate-300 border border-white/12'
              }`}
            >
              {persistentEnabled ? 'Сохранение: ВКЛ' : 'Сохранение: ВЫКЛ'}
            </button>
            <button
              type="button"
              onClick={handleRestartSimulation}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-white/8 hover:bg-white/14 text-slate-100 transition-colors whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Перезапустить Lens
            </button>
          </div>
        </div>

        {restartBanner && (
          <div className="px-4 py-2.5 rounded-xl bg-[#5EF0C2]/10 border border-[#5EF0C2]/30 text-xs text-[#5EF0C2] flex items-center justify-between gap-2">
            <span>{restartBanner}</span>
            <button type="button" onClick={() => setRestartBanner(null)} className="text-slate-400 hover:text-white">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Segmented Inspector Tabs */}
        <div className="bg-[#121821] border border-white/10 rounded-2xl overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 border-b border-white/8">
            <div className="flex items-center gap-1 p-1 bg-[#0B0F14] rounded-lg">
              <button
                type="button"
                onClick={() => setInspectorPanel('origins')}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                  inspectorPanel === 'origins' ? 'bg-[#1A2330] text-[#5EF0C2]' : 'text-slate-400 hover:text-white'
                }`}
              >
                Откуда что качается ({traces.length})
              </button>
              <button
                type="button"
                onClick={() => setInspectorPanel('storage')}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                  inspectorPanel === 'storage' ? 'bg-[#1A2330] text-[#5EF0C2]' : 'text-slate-400 hover:text-white'
                }`}
              >
                Данные сайтов ({siteRecords.length})
              </button>
              <button
                type="button"
                onClick={() => setInspectorPanel('downloads')}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                  inspectorPanel === 'downloads' ? 'bg-[#1A2330] text-[#5EF0C2]' : 'text-slate-400 hover:text-white'
                }`}
              >
                Загрузки и Blob ({downloadTraces.length})
              </button>
            </div>
            <button
              type="button"
              onClick={onOpenOriginTab}
              className="hidden sm:inline-flex items-center gap-1 text-xs font-medium text-[#5EF0C2] hover:underline whitespace-nowrap"
            >
              Граф источников
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Panel Body */}
          <div className="p-4">
            {inspectorPanel === 'origins' && (
              <div className="space-y-2.5 max-h-[430px] overflow-y-auto pr-1">
                {traces.length === 0 ? (
                  <div className="py-12 text-center text-sm text-slate-400">
                    Откройте сайт или нажмите «Скачать Blob-архив», чтобы увидеть цепочку источников.
                  </div>
                ) : (
                  [...traces].reverse().map((item) => (
                    <div
                      key={item.id}
                      className="p-3 rounded-xl bg-[#0B0F14] border border-white/8 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-3 text-xs">
                        <div className="flex items-center gap-2 font-mono">
                          <span className="text-[#5EF0C2] font-semibold uppercase">{item.kind}</span>
                          <span className="text-slate-500">·</span>
                          <span className="text-slate-300">{item.cdnProvider || 'Origin'}</span>
                          {item.status && (
                            <>
                              <span className="text-slate-500">·</span>
                              <span className="text-slate-300 tabular-nums">HTTP {item.status}</span>
                            </>
                          )}
                        </div>
                        <span className="font-mono text-xs text-slate-400 tabular-nums">
                          {formatBytes(item.bytes)}
                        </span>
                      </div>

                      {item.resolvedSourceURL && item.resolvedSourceURL !== item.targetURL && (
                        <div className="text-xs font-mono text-[#5EF0C2] break-all">
                          Источник: {item.resolvedSourceURL}
                        </div>
                      )}
                      <div className="text-xs font-mono text-slate-200 break-all">
                        Цель: {item.targetURL}
                      </div>
                      <div className="text-xs text-slate-400 font-mono truncate">
                        Инициатор: {item.initiatorFunction} @ {item.initiatorScript}
                        {item.initiatorLine ? `:${item.initiatorLine}` : ''}
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}

            {inspectorPanel === 'storage' && (
              <div className="space-y-2.5 max-h-[430px] overflow-y-auto pr-1">
                {siteRecords.length === 0 ? (
                  <div className="py-12 text-center space-y-2">
                    <div className="text-sm text-slate-300">Сохранённых данных сайтов нет</div>
                    <p className="text-xs text-slate-400">
                      Включите сохранение и нажмите «Записать Cookies / IDB» на экране устройства.
                    </p>
                  </div>
                ) : (
                  siteRecords.map((rec) => (
                    <div
                      key={rec.domain}
                      className="p-3.5 rounded-xl bg-[#0B0F14] border border-white/8 flex items-center justify-between gap-4"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2 text-sm font-medium text-white">
                          <CheckCircle2 className="w-4 h-4 text-[#5EF0C2] shrink-0" />
                          <span className="truncate">{rec.domain}</span>
                        </div>
                        <div className="text-xs text-slate-400 flex flex-wrap items-center gap-x-2 gap-y-0.5 tabular-nums">
                          <span>Cookies: {rec.cookiesCount}</span>
                          <span aria-hidden="true">·</span>
                          <span>LocalStorage: {rec.localStorageKeys} ключей</span>
                          <span aria-hidden="true">·</span>
                          <span>IndexedDB: {rec.indexedDBs.join(', ') || 'нет'}</span>
                          <span aria-hidden="true">·</span>
                          <span>Обновлено: {rec.lastUpdated}</span>
                        </div>
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        <span className="text-xs font-mono text-slate-200 tabular-nums">
                          {formatBytes(rec.approxBytes)}
                        </span>
                        <button
                          type="button"
                          onClick={() => onRemoveSiteDomain(rec.domain)}
                          aria-label={`Очистить данные ${rec.domain}`}
                          className="p-2 rounded-lg bg-white/6 hover:bg-red-500/20 text-slate-400 hover:text-red-300 transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}

            {inspectorPanel === 'downloads' && (
              <div className="space-y-3 max-h-[430px] overflow-y-auto pr-1">
                <div className="p-3 rounded-xl bg-[#0B0F14] border border-white/8 flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2 text-slate-300">
                    <HardDrive className="w-4 h-4 text-[#5EF0C2]" />
                    <span>Потоковый архиватор StreamingZip.swift (ZIP64, буфер 1 МБ)</span>
                  </div>
                  <span className="font-mono text-[#5EF0C2] tabular-nums">Квота {storageQuotaGB} ГБ</span>
                </div>

                {downloadTraces.length === 0 ? (
                  <div className="py-10 text-center text-sm text-slate-400">
                    Нажмите «Скачать Blob-архив» слева, чтобы отследить источник загрузки.
                  </div>
                ) : (
                  [...downloadTraces].reverse().map((dl) => (
                    <div key={dl.id} className="p-3 rounded-xl bg-[#0B0F14] border border-white/8 space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-white">
                          {dl.contentType || 'archive.bin'} · {dl.cdnProvider}
                        </span>
                        <span className="font-mono text-[#5EF0C2] tabular-nums">{formatBytes(dl.bytes)}</span>
                      </div>
                      <div className="text-xs font-mono text-slate-400 break-all">
                        Blob URL: {dl.targetURL}
                      </div>
                      <div className="text-xs font-mono text-[#5EF0C2] break-all">
                        Реальный источник: {dl.resolvedSourceURL || dl.targetURL}
                      </div>
                      <div className="text-xs font-mono text-slate-400 truncate">
                        Вызвал: {dl.initiatorScript}:{dl.initiatorLine ?? 1} ({dl.initiatorFunction})
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
