import React, { useEffect, useState } from 'react';
import { Check, Copy, Download, FileCode2 } from 'lucide-react';
import { FILE_DIFF_SUMMARIES, formatBytes } from '../data/lensSpec';

interface RepoFile {
  path: string;
  size: number;
  content: string;
}

export const CodeExplorerView: React.FC = () => {
  const [files, setFiles] = useState<RepoFile[]>([]);
  const [totalProjectFiles, setTotalProjectFiles] = useState<number>(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedPath, setSelectedPath] = useState<string>('Lens/Browser.swift');
  const [filterMode, setFilterMode] = useState<'all' | 'new' | 'upgraded'>('all');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let active = true;
    fetch('/api/lens/files')
      .then((res) => {
        if (!res.ok) throw new Error('Не удалось загрузить исходники проекта');
        return res.json();
      })
      .then((data) => {
        if (!active) return;
        setFiles(data.files || []);
        setTotalProjectFiles(data.totalProjectFiles || 0);
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Ошибка загрузки');
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const visibleFiles = files.filter((f) => {
    if (filterMode === 'all') return true;
    const meta = FILE_DIFF_SUMMARIES.find((d) => d.path === f.path);
    return meta ? meta.status === filterMode : filterMode === 'upgraded';
  });

  const activeFile = files.find((f) => f.path === selectedPath) ?? visibleFiles[0] ?? null;
  const activeDiff = FILE_DIFF_SUMMARIES.find((d) => d.path === activeFile?.path);

  const handleCopy = async () => {
    if (!activeFile) return;
    try {
      await navigator.clipboard.writeText(activeFile.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-[#121821] border border-white/10 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="text-sm font-semibold text-white">
            Доработанный Xcode-проект Lens ({totalProjectFiles || 45} файлов · готов к сборке IPA)
          </div>
          <p className="text-xs text-slate-400">
            Все новые Swift/JS-файлы уже прописаны в Lens.xcodeproj/project.pbxproj для GitHub Actions unsigned.yml
          </p>
        </div>
        <a
          href="/api/lens/download-zip"
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold bg-[#5EF0C2] text-[#0B0F14] hover:bg-[#49dcb0] transition-colors whitespace-nowrap shrink-0"
        >
          <Download className="w-3.5 h-3.5" />
          Скачать проект (.zip)
        </a>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-300">{error}</div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* File Tree */}
        <div className="lg:col-span-4 bg-[#121821] border border-white/10 rounded-2xl overflow-hidden">
          <div className="p-3 border-b border-white/8 flex items-center gap-1 bg-[#0E131B]">
            {(['all', 'upgraded', 'new'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setFilterMode(mode)}
                className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                  filterMode === mode ? 'bg-[#1A2330] text-[#5EF0C2]' : 'text-slate-400 hover:text-white'
                }`}
              >
                {mode === 'all' ? 'Все' : mode === 'upgraded' ? 'Исправлены' : 'Новые'}
              </button>
            ))}
          </div>

          <div className="divide-y divide-white/6 max-h-[560px] overflow-y-auto">
            {loading ? (
              <div className="p-6 text-xs text-slate-400">Чтение файлов проекта…</div>
            ) : (
              visibleFiles.map((file) => {
                const diff = FILE_DIFF_SUMMARIES.find((d) => d.path === file.path);
                const isSelected = activeFile?.path === file.path;
                return (
                  <button
                    key={file.path}
                    type="button"
                    onClick={() => setSelectedPath(file.path)}
                    className={`w-full text-left px-3.5 py-2.5 flex items-center justify-between gap-2 transition-colors ${
                      isSelected ? 'bg-[#5EF0C2]/10' : 'hover:bg-white/[0.03]'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <FileCode2 className={`w-3.5 h-3.5 shrink-0 ${isSelected ? 'text-[#5EF0C2]' : 'text-slate-500'}`} />
                      <span className={`text-xs font-mono truncate ${isSelected ? 'text-white font-medium' : 'text-slate-300'}`}>
                        {file.path}
                      </span>
                    </div>
                    <span className="text-[11px] font-mono text-slate-500 shrink-0 tabular-nums">
                      {diff?.status === 'new' ? 'NEW · ' : ''}
                      {formatBytes(file.size)}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Code & Diff Viewer */}
        <div className="lg:col-span-8 bg-[#121821] border border-white/10 rounded-2xl overflow-hidden">
          {activeFile ? (
            <>
              <div className="px-4 py-3 border-b border-white/8 flex items-center justify-between gap-3 bg-[#0E131B]">
                <span className="text-xs font-mono text-white truncate">{activeFile.path}</span>
                <button
                  type="button"
                  onClick={handleCopy}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-white/8 hover:bg-white/14 text-slate-200 transition-colors whitespace-nowrap shrink-0"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-[#5EF0C2]" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied ? 'Скопировано' : 'Копировать код'}
                </button>
              </div>

              {activeDiff && (
                <div className="p-4 border-b border-white/8 bg-[#0B0F14] space-y-3">
                  <div className="text-xs text-slate-200">{activeDiff.summary}</div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-[11px] font-mono">
                    <div className="p-2.5 rounded-lg bg-red-500/8 border border-red-500/20 text-red-200 overflow-x-auto">
                      <div className="text-red-400 mb-1">Было (v2.2)</div>
                      <pre className="whitespace-pre-wrap">{activeDiff.beforeSnippet}</pre>
                    </div>
                    <div className="p-2.5 rounded-lg bg-[#5EF0C2]/8 border border-[#5EF0C2]/25 text-[#b5fae2] overflow-x-auto">
                      <div className="text-[#5EF0C2] mb-1">Стало (v2.3)</div>
                      <pre className="whitespace-pre-wrap">{activeDiff.afterSnippet}</pre>
                    </div>
                  </div>
                </div>
              )}

              <pre className="p-4 text-xs font-mono text-slate-200 overflow-x-auto max-h-[460px] overflow-y-auto leading-relaxed">
                <code>{activeFile.content}</code>
              </pre>
            </>
          ) : (
            <div className="p-12 text-center text-sm text-slate-400">Выберите файл для просмотра.</div>
          )}
        </div>
      </div>
    </div>
  );
};
