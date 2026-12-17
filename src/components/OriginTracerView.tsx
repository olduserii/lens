import React, { useMemo, useState } from 'react';
import { ArrowRight, Copy, Check, Search } from 'lucide-react';
import { formatBytes, type OriginKind, type TraceEvent } from '../data/lensSpec';

interface OriginTracerViewProps {
  traces: TraceEvent[];
}

const KIND_FILTERS: Array<{ key: 'all' | OriginKind; label: string }> = [
  { key: 'all', label: 'Все' },
  { key: 'download', label: 'Загрузки' },
  { key: 'blob', label: 'Blob' },
  { key: 'fetch', label: 'Fetch' },
  { key: 'XHR', label: 'XHR' },
  { key: 'wasm', label: 'WASM' },
  { key: 'media', label: 'Медиа' },
  { key: 'script', label: 'Скрипты' },
];

export const OriginTracerView: React.FC<OriginTracerViewProps> = ({ traces }) => {
  const [query, setQuery] = useState('');
  const [kindFilter, setKindFilter] = useState<'all' | OriginKind>('all');
  const [groupByHost, setGroupByHost] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(traces[traces.length - 1]?.id ?? null);
  const [copiedJSON, setCopiedJSON] = useState(false);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return traces.filter((t) => {
      if (kindFilter !== 'all' && t.kind !== kindFilter) return false;
      if (!q) return true;
      return [t.targetURL, t.resolvedSourceURL, t.initiatorScript, t.initiatorFunction, t.cdnProvider, t.contentType]
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [traces, kindFilter, query]);

  const grouped = useMemo(() => {
    const map = new Map<string, { host: string; cdn: string; totalBytes: number; items: TraceEvent[] }>();
    for (const item of filtered) {
      const primary = item.resolvedSourceURL || item.targetURL;
      let host = 'blob / inline';
      try {
        host = new URL(primary).host || host;
      } catch {
        // ignore
      }
      const existing = map.get(host) ?? {
        host,
        cdn: item.cdnProvider || 'Origin Server',
        totalBytes: 0,
        items: [],
      };
      existing.totalBytes += item.bytes ?? 0;
      existing.items.push(item);
      map.set(host, existing);
    }
    return Array.from(map.values()).sort((a, b) => b.items.length - a.items.length);
  }, [filtered]);

  const selected = filtered.find((t) => t.id === selectedId) ?? filtered[filtered.length - 1] ?? null;

  const handleCopyGraph = async () => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(filtered, null, 2));
      setCopiedJSON(true);
      setTimeout(() => setCopiedJSON(false), 1800);
    } catch {
      // ignore clipboard restriction
    }
  };

  return (
    <div className="space-y-6">
      {/* Filter & Search Bar */}
      <div className="bg-[#121821] border border-white/10 rounded-2xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-[#0B0F14] rounded-lg">
          {KIND_FILTERS.map((f) => (
            <button
              key={f.key}
              type="button"
              onClick={() => setKindFilter(f.key)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                kindFilter === f.key ? 'bg-[#1A2330] text-[#5EF0C2]' : 'text-slate-400 hover:text-white'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 sm:w-72">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Фильтр по URL, скрипту, CDN..."
              className="w-full bg-[#0B0F14] border border-white/10 rounded-lg pl-9 pr-3 py-1.5 text-xs text-slate-100 focus:outline-none focus:border-[#5EF0C2]"
            />
          </div>
          <button
            type="button"
            onClick={() => setGroupByHost(!groupByHost)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
              groupByHost
                ? 'bg-[#5EF0C2]/12 border-[#5EF0C2]/40 text-[#5EF0C2]'
                : 'bg-[#0B0F14] border-white/10 text-slate-300'
            }`}
          >
            {groupByHost ? 'Группировка по хосту: ВКЛ' : 'Список по времени'}
          </button>
          <button
            type="button"
            onClick={handleCopyGraph}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-white/8 hover:bg-white/14 text-slate-200 transition-colors whitespace-nowrap shrink-0"
          >
            {copiedJSON ? <Check className="w-3.5 h-3.5 text-[#5EF0C2]" /> : <Copy className="w-3.5 h-3.5" />}
            {copiedJSON ? 'JSON скопирован' : 'Экспорт JSON'}
          </button>
        </div>
      </div>

      {/* Main Split: Left List / Host Groups, Right 4-Step Attribution Chain */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 bg-[#121821] border border-white/10 rounded-2xl overflow-hidden">
          <div className="px-4 py-3 border-b border-white/8 flex items-center justify-between text-xs text-slate-400">
            <span>Журнал SourceTracer.js + OriginGraph.swift</span>
            <span className="font-mono tabular-nums">{filtered.length} записей</span>
          </div>

          {filtered.length === 0 ? (
            <div className="p-12 text-center text-sm text-slate-400">
              По текущему фильтру ничего не найдено. Сбросьте фильтр или откройте сайт в симуляторе.
            </div>
          ) : groupByHost ? (
            <div className="divide-y divide-white/8 max-h-[540px] overflow-y-auto">
              {grouped.map((grp) => (
                <div key={grp.host} className="p-4 space-y-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <div className="font-medium text-white">
                      {grp.host} <span className="text-slate-500">·</span>{' '}
                      <span className="text-[#5EF0C2]">{grp.cdn}</span>
                    </div>
                    <div className="font-mono text-slate-400 tabular-nums">
                      {grp.items.length} файл. · {formatBytes(grp.totalBytes)}
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    {grp.items.map((item) => {
                      const active = selected?.id === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => setSelectedId(item.id)}
                          className={`w-full text-left p-2.5 rounded-xl border transition-colors ${
                            active
                              ? 'bg-[#5EF0C2]/10 border-[#5EF0C2]/40'
                              : 'bg-[#0B0F14] border-white/6 hover:border-white/15'
                          }`}
                        >
                          <div className="flex items-center justify-between text-xs mb-1">
                            <span className="font-mono text-[#5EF0C2] uppercase">{item.kind} · {item.method}</span>
                            <span className="font-mono text-slate-400 tabular-nums">{formatBytes(item.bytes)}</span>
                          </div>
                          <div className="text-xs font-mono text-slate-200 truncate">
                            {item.resolvedSourceURL || item.targetURL}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="divide-y divide-white/8 max-h-[540px] overflow-y-auto">
              {[...filtered].reverse().map((item) => {
                const active = selected?.id === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSelectedId(item.id)}
                    className={`w-full text-left px-4 py-3 transition-colors ${
                      active ? 'bg-[#5EF0C2]/10' : 'hover:bg-white/[0.03]'
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs mb-1">
                      <span className="font-mono text-[#5EF0C2] uppercase">
                        {item.kind} · {item.cdnProvider}
                      </span>
                      <span className="font-mono text-slate-400 tabular-nums">{formatBytes(item.bytes)}</span>
                    </div>
                    <div className="text-xs font-mono text-slate-200 truncate">
                      {item.resolvedSourceURL || item.targetURL}
                    </div>
                    <div className="text-[11px] font-mono text-slate-500 truncate mt-0.5">
                      {item.initiatorFunction} @ {item.initiatorScript}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Right: 4-Stage Origin Attribution Chain */}
        <div className="lg:col-span-5 bg-[#121821] border border-white/10 rounded-2xl p-5 space-y-4">
          <div className="border-b border-white/8 pb-3">
            <h3 className="text-base font-semibold text-white">Цепочка происхождения</h3>
            <p className="text-xs text-slate-400 mt-1">
              Полная трассировка от строки JS-кода до CDN-сервера и локального файла на iPhone
            </p>
          </div>

          {!selected ? (
            <div className="py-12 text-center text-sm text-slate-400">
              Выберите запрос или загрузку слева.
            </div>
          ) : (
            <div className="space-y-3">
              <div className="p-3.5 rounded-xl bg-[#0B0F14] border border-white/8 space-y-1">
                <div className="text-xs text-slate-400">01. Инициатор в JS (стек вызовов)</div>
                <div className="text-xs font-mono text-white break-all">{selected.initiatorScript || 'inline'}</div>
                <div className="text-xs font-mono text-[#5EF0C2]">
                  {selected.initiatorFunction} · строка {selected.initiatorLine ?? 1}
                </div>
              </div>

              <div className="flex justify-center text-slate-600">
                <ArrowRight className="w-4 h-4 rotate-90" />
              </div>

              <div className="p-3.5 rounded-xl bg-[#0B0F14] border border-white/8 space-y-1">
                <div className="text-xs text-slate-400">02. Исходный сетевой URL и редиректы</div>
                <div className="text-xs font-mono text-slate-100 break-all">
                  {selected.resolvedSourceURL || selected.targetURL}
                </div>
                {selected.redirects.length > 0 && (
                  <div className="pt-1 space-y-0.5">
                    {selected.redirects.map((r, i) => (
                      <div key={i} className="text-[11px] font-mono text-amber-300 break-all">
                        ↳ {r}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex justify-center text-slate-600">
                <ArrowRight className="w-4 h-4 rotate-90" />
              </div>

              <div className="p-3.5 rounded-xl bg-[#0B0F14] border border-white/8 space-y-1">
                <div className="text-xs text-slate-400">03. Инфраструктура и CDN-узел</div>
                <div className="text-sm font-medium text-white">{selected.cdnProvider || 'Origin Server'}</div>
                <div className="text-xs text-slate-400 font-mono tabular-nums">
                  Метод: {selected.method} · HTTP {selected.status ?? 200} · {formatBytes(selected.bytes)}
                </div>
              </div>

              <div className="flex justify-center text-slate-600">
                <ArrowRight className="w-4 h-4 rotate-90" />
              </div>

              <div className="p-3.5 rounded-xl bg-[#0B0F14] border border-[#5EF0C2]/30 space-y-1">
                <div className="text-xs text-[#5EF0C2]">04. Итоговый объект в WebKit / WKDownload</div>
                <div className="text-xs font-mono text-slate-100 break-all">{selected.targetURL}</div>
                <div className="text-xs font-mono text-slate-400">{selected.contentType || 'application/octet-stream'}</div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
