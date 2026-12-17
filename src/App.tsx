import React, { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import {
  PRESET_SCENARIOS,
  type SimTab,
  type SiteStorageRecord,
  type TraceEvent,
} from './data/lensSpec';
import { SimulatorView } from './components/SimulatorView';
import { OriginTracerView } from './components/OriginTracerView';
import { MemoryQuotaView } from './components/MemoryQuotaView';
import { CodeExplorerView } from './components/CodeExplorerView';

type SectionKey = 'simulator' | 'origins' | 'memory' | 'code';

const STORAGE_KEY_RECORDS = 'lens.workbench.siteRecords.v2';
const STORAGE_KEY_TABS = 'lens.workbench.tabs.v2';
const STORAGE_KEY_PERSIST = 'lens.workbench.persistent.v2';
const STORAGE_KEY_QUOTA = 'lens.workbench.quotaGB.v2';
const STORAGE_KEY_RAM = 'lens.workbench.ramMB.v2';

function loadInitialRecords(): SiteStorageRecord[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_RECORDS);
    if (raw) return JSON.parse(raw) as SiteStorageRecord[];
  } catch {
    // ignore
  }
  return [
    {
      ...PRESET_SCENARIOS[0].storageSeed,
      persistent: true,
      lastUpdated: '15:04:12',
    },
  ];
}

function loadInitialTabs(): SimTab[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_TABS);
    if (raw) {
      const parsed = JSON.parse(raw) as SimTab[];
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch {
    // ignore
  }
  return [
    {
      id: 'tab-1',
      title: PRESET_SCENARIOS[0].title,
      url: PRESET_SCENARIOS[0].url,
      isPrivate: false,
      isPWA: false,
      scenarioKey: PRESET_SCENARIOS[0].key,
    },
  ];
}

export default function App() {
  const [section, setSection] = useState<SectionKey>('simulator');
  const [persistentEnabled, setPersistentEnabled] = useState<boolean>(() => {
    const saved = localStorage.getItem(STORAGE_KEY_PERSIST);
    return saved === null ? true : saved === 'true';
  });
  const [storageQuotaGB, setStorageQuotaGB] = useState<number>(() => {
    const saved = Number(localStorage.getItem(STORAGE_KEY_QUOTA));
    return saved >= 1 && saved <= 128 ? saved : 16;
  });
  const [memoryBudgetMB, setMemoryBudgetMB] = useState<number>(() => {
    const saved = Number(localStorage.getItem(STORAGE_KEY_RAM));
    return saved >= 256 && saved <= 4096 ? saved : 1024;
  });
  const [tabs, setTabs] = useState<SimTab[]>(loadInitialTabs);
  const [activeTabId, setActiveTabId] = useState<string>(() => loadInitialTabs()[0].id);
  const [siteRecords, setSiteRecords] = useState<SiteStorageRecord[]>(loadInitialRecords);
  const [traces, setTraces] = useState<TraceEvent[]>(() => PRESET_SCENARIOS[0].traces);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY_PERSIST, String(persistentEnabled));
  }, [persistentEnabled]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY_QUOTA, String(storageQuotaGB));
  }, [storageQuotaGB]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY_RAM, String(memoryBudgetMB));
  }, [memoryBudgetMB]);

  useEffect(() => {
    if (persistentEnabled) {
      localStorage.setItem(STORAGE_KEY_RECORDS, JSON.stringify(siteRecords));
      localStorage.setItem(
        STORAGE_KEY_TABS,
        JSON.stringify(tabs.filter((t) => !t.isPrivate)),
      );
    } else {
      localStorage.removeItem(STORAGE_KEY_RECORDS);
      localStorage.removeItem(STORAGE_KEY_TABS);
    }
  }, [siteRecords, tabs, persistentEnabled]);

  const handleAddTab = (isPrivate: boolean) => {
    const nextId = `tab-${Date.now()}`;
    const preset = PRESET_SCENARIOS[tabs.length % PRESET_SCENARIOS.length];
    const nextTab: SimTab = {
      id: nextId,
      title: isPrivate ? 'Приватная вкладка' : preset.title,
      url: preset.url,
      isPrivate,
      isPWA: false,
      scenarioKey: preset.key,
    };
    setTabs((prev) => [...prev, nextTab]);
    setActiveTabId(nextId);
  };

  const handleCloseTab = (id: string) => {
    setTabs((prev) => {
      const remaining = prev.filter((t) => t.id !== id);
      if (remaining.length === 0) return prev;
      if (activeTabId === id) {
        setActiveTabId(remaining[remaining.length - 1].id);
      }
      return remaining;
    });
  };

  const handleNavigateTab = (id: string, url: string, title: string, scenarioKey: string) => {
    setTabs((prev) =>
      prev.map((t) => (t.id === id ? { ...t, url, title, scenarioKey } : t)),
    );
    const preset = PRESET_SCENARIOS.find((p) => p.key === scenarioKey);
    if (preset) {
      setTraces(preset.traces);
    }
  };

  const handleRecordSiteData = (record: SiteStorageRecord) => {
    setSiteRecords((prev) => {
      const rest = prev.filter((r) => r.domain !== record.domain);
      return [record, ...rest];
    });
  };

  const handleRemoveSiteDomain = (domain: string) => {
    setSiteRecords((prev) => prev.filter((r) => r.domain !== domain));
  };

  const handleSimulateAppRestart = () => {
    if (persistentEnabled) {
      setTabs((prev) => {
        const persisted = prev.filter((t) => !t.isPrivate);
        const nextTabs = persisted.length > 0 ? persisted : [loadInitialTabs()[0]];
        setActiveTabId(nextTabs[0].id);
        return nextTabs;
      });
    } else {
      setSiteRecords([]);
      const fresh: SimTab = {
        id: `tab-${Date.now()}`,
        title: PRESET_SCENARIOS[0].title,
        url: PRESET_SCENARIOS[0].url,
        isPrivate: false,
        isPWA: false,
        scenarioKey: PRESET_SCENARIOS[0].key,
      };
      setTabs([fresh]);
      setActiveTabId(fresh.id);
    }
  };

  const navItems: Array<{ key: SectionKey; label: string }> = [
    { key: 'simulator', label: 'Симулятор' },
    { key: 'origins', label: 'Источники' },
    { key: 'memory', label: 'Память и ГБ' },
    { key: 'code', label: 'Код Swift' },
  ];

  return (
    <div className="min-h-screen bg-[#0B0F14] text-slate-100">
      {/* Strict 3-Zone Top Bar */}
      <header className="border-b border-white/8 bg-[#0B0F14]/95 sticky top-0 z-30 backdrop-blur">
        <div className="max-w-[1440px] mx-auto px-6 py-3.5 flex items-center justify-between gap-8">
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              setSection('simulator');
            }}
            className="text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0 font-display"
          >
            Lens iOS
          </a>

          <nav className="flex items-center gap-6 overflow-x-auto">
            {navItems.map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => setSection(item.key)}
                className={`text-sm font-medium pb-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                  section === item.key
                    ? 'text-[#5EF0C2] border-[#5EF0C2]'
                    : 'text-slate-400 border-transparent hover:text-white'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          <div className="shrink-0">
            <a
              href="/api/lens/download-zip"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold bg-[#5EF0C2] text-[#0B0F14] hover:bg-[#49dcb0] transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              Скачать ZIP
            </a>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-[1440px] mx-auto px-6 py-7 space-y-6">
        {/* Focused Context Header */}
        <section className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-white/8 pb-5">
          <div className="space-y-1.5 max-w-3xl">
            <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-white text-balance">
              {section === 'simulator' && 'Браузер Lens · сохранение сайтов и живая трассировка'}
              {section === 'origins' && 'Трассировка источников загрузок и Blob-потоков'}
              {section === 'memory' && 'Управление памятью, квотами в ГБ и потоковым ZIP64'}
              {section === 'code' && 'Исходный код Swift, diff и готовый проект Xcode'}
            </h1>
            <p className="text-sm text-slate-400">
              kokoshneyne05/lens-ios · Постоянный WKWebsiteDataStore · Лимиты до 128 ГБ · Атрибуция инициатора, редиректов и CDN
            </p>
          </div>

          <div className="flex items-center gap-6 text-xs text-slate-400 font-mono tabular-nums shrink-0">
            <div>
              <span className="text-slate-500">Квота: </span>
              <span className="text-white">{storageQuotaGB} ГБ</span>
            </div>
            <div>
              <span className="text-slate-500">RAM-бюджет: </span>
              <span className="text-white">{memoryBudgetMB} МБ</span>
            </div>
            <div>
              <span className="text-slate-500">Сайты: </span>
              <span className="text-[#5EF0C2]">{siteRecords.length} сохр.</span>
            </div>
          </div>
        </section>

        {section === 'simulator' && (
          <SimulatorView
            tabs={tabs}
            activeTabId={activeTabId}
            onSelectTab={setActiveTabId}
            onAddTab={handleAddTab}
            onCloseTab={handleCloseTab}
            onNavigateTab={handleNavigateTab}
            persistentEnabled={persistentEnabled}
            onTogglePersistent={setPersistentEnabled}
            storageQuotaGB={storageQuotaGB}
            siteRecords={siteRecords}
            onRecordSiteData={handleRecordSiteData}
            onRemoveSiteDomain={handleRemoveSiteDomain}
            onSimulateAppRestart={handleSimulateAppRestart}
            traces={traces}
            onAppendTrace={(t) => setTraces((prev) => [...prev, t])}
            onOpenOriginTab={() => setSection('origins')}
          />
        )}

        {section === 'origins' && <OriginTracerView traces={traces} />}

        {section === 'memory' && (
          <MemoryQuotaView
            storageQuotaGB={storageQuotaGB}
            onChangeStorageQuotaGB={setStorageQuotaGB}
            memoryBudgetMB={memoryBudgetMB}
            onChangeMemoryBudgetMB={setMemoryBudgetMB}
          />
        )}

        {section === 'code' && <CodeExplorerView />}
      </main>
    </div>
  );
}
