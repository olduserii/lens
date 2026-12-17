import React, { useState } from 'react';
import { AlertTriangle, Cpu, HardDrive, RefreshCw } from 'lucide-react';
import { BOTTLENECK_MATRIX } from '../data/lensSpec';

interface MemoryQuotaViewProps {
  storageQuotaGB: number;
  onChangeStorageQuotaGB: (val: number) => void;
  memoryBudgetMB: number;
  onChangeMemoryBudgetMB: (val: number) => void;
}

export const MemoryQuotaView: React.FC<MemoryQuotaViewProps> = ({
  storageQuotaGB,
  onChangeStorageQuotaGB,
  memoryBudgetMB,
  onChangeMemoryBudgetMB,
}) => {
  const [zipChunkMB, setZipChunkMB] = useState(1);
  const [timingBuffer, setTimingBuffer] = useState(10000);
  const [simulatedUsedGB, setSimulatedUsedGB] = useState(2.4);
  const [pressureNote, setPressureNote] = useState<string | null>(null);

  const physicalDeviceRAMGB = 8; // iPhone 15 Pro / 16 Pro reference
  const usageRatio = Math.min(1, simulatedUsedGB / storageQuotaGB);
  const zipPeakRAMMB = zipChunkMB * 4; // header + CRC32 + read/write chunk

  const handleSimulateMemoryWarning = () => {
    setPressureNote(
      `didReceiveMemoryWarning: кэш URLCache очищен, неактивные вкладки переведены в спящий режим. В оперативной памяти остаётся < ${Math.round(
        memoryBudgetMB * 0.35,
      )} МБ, cookies и открытые URL сохранены.`,
    );
  };

  const handleSimulateQuotaFill = () => {
    const nextUsed = Number((storageQuotaGB * 1.12).toFixed(1));
    setSimulatedUsedGB(nextUsed);
    setTimeout(() => {
      setSimulatedUsedGB(Number((storageQuotaGB * 0.72).toFixed(1)));
      setPressureNote(
        `MemoryManager.enforceDiskQuota: обнаружено превышение (${nextUsed} ГБ > ${storageQuotaGB} ГБ). Старые незакреплённые кэши удалены по LRU.`,
      );
    }, 550);
  };

  return (
    <div className="space-y-6">
      {/* Configurator + Telemetry Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-[#121821] border border-white/10 rounded-2xl p-5 space-y-5">
          <div>
            <h2 className="text-lg font-semibold text-white">Конфигуратор памяти и дисковых квот в ГБ</h2>
            <p className="text-xs text-slate-400 mt-1">
              Параметры напрямую соответствуют BrowserPreferences, MemoryManager.swift и StreamingZip.swift
            </p>
          </div>

          <div className="space-y-4">
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="quota-gb" className="text-slate-200 font-medium">
                  Квота хранилища LensGames (диск)
                </label>
                <span className="font-mono text-[#5EF0C2] font-semibold tabular-nums">{storageQuotaGB} ГБ</span>
              </div>
              <input
                id="quota-gb"
                type="range"
                min={1}
                max={128}
                step={1}
                value={storageQuotaGB}
                onChange={(e) => onChangeStorageQuotaGB(Number(e.target.value))}
                className="w-full accent-[#5EF0C2]"
              />
              <div className="flex justify-between text-[11px] font-mono text-slate-500 tabular-nums">
                <span>1 ГБ</span>
                <span>32 ГБ</span>
                <span>64 ГБ</span>
                <span>128 ГБ</span>
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="ram-mb" className="text-slate-200 font-medium">
                  Бюджет RAM для инспектора и потоков
                </label>
                <span className="font-mono text-[#5EF0C2] font-semibold tabular-nums">
                  {memoryBudgetMB >= 1024 ? `${(memoryBudgetMB / 1024).toFixed(2)} ГБ (${memoryBudgetMB} МБ)` : `${memoryBudgetMB} МБ`}
                </span>
              </div>
              <input
                id="ram-mb"
                type="range"
                min={256}
                max={4096}
                step={256}
                value={memoryBudgetMB}
                onChange={(e) => onChangeMemoryBudgetMB(Number(e.target.value))}
                className="w-full accent-[#5EF0C2]"
              />
              <div className="flex justify-between text-[11px] font-mono text-slate-500 tabular-nums">
                <span>256 МБ</span>
                <span>1 ГБ</span>
                <span>2 ГБ</span>
                <span>4 ГБ</span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
              <div className="space-y-1.5">
                <div className="flex justify-between text-xs">
                  <span className="text-slate-300">Буфер StreamingZip64</span>
                  <span className="font-mono text-white tabular-nums">{zipChunkMB} МБ</span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={16}
                  step={1}
                  value={zipChunkMB}
                  onChange={(e) => setZipChunkMB(Number(e.target.value))}
                  className="w-full accent-[#5EF0C2]"
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex justify-between text-xs">
                  <span className="text-slate-300">Буфер Resource Timing</span>
                  <span className="font-mono text-white tabular-nums">{timingBuffer.toLocaleString('ru-RU')}</span>
                </div>
                <input
                  type="range"
                  min={1500}
                  max={25000}
                  step={500}
                  value={timingBuffer}
                  onChange={(e) => setTimingBuffer(Number(e.target.value))}
                  className="w-full accent-[#5EF0C2]"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Right: Live Pressure & ZIP64 Simulation */}
        <div className="lg:col-span-5 bg-[#121821] border border-white/10 rounded-2xl p-5 flex flex-col justify-between gap-4">
          <div className="space-y-4">
            <h3 className="text-base font-semibold text-white">Состояние памяти и диска</h3>

            <div className="p-3.5 rounded-xl bg-[#0B0F14] border border-white/8 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="flex items-center gap-1.5 text-slate-300">
                  <HardDrive className="w-3.5 h-3.5 text-[#5EF0C2]" />
                  Использование квоты диска
                </span>
                <span className="font-mono text-white tabular-nums">
                  {simulatedUsedGB.toFixed(1)} / {storageQuotaGB} ГБ
                </span>
              </div>
              <div className="h-2 bg-white/8 rounded-full overflow-hidden">
                <div
                  className={`h-full transition-all duration-300 ${
                    usageRatio > 0.9 ? 'bg-amber-400' : 'bg-[#5EF0C2]'
                  }`}
                  style={{ width: `${Math.round(usageRatio * 100)}%` }}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-[#0B0F14] border border-white/8">
                <div className="text-slate-400 mb-1 flex items-center gap-1.5">
                  <Cpu className="w-3.5 h-3.5 text-[#5EF0C2]" />
                  RAM устройства
                </div>
                <div className="font-mono text-white text-sm font-semibold tabular-nums">
                  {physicalDeviceRAMGB}.0 ГБ
                </div>
              </div>
              <div className="p-3 rounded-xl bg-[#0B0F14] border border-white/8">
                <div className="text-slate-400 mb-1">Пик RAM при ZIP64</div>
                <div className="font-mono text-[#5EF0C2] text-sm font-semibold tabular-nums">
                  ~{zipPeakRAMMB} МБ
                </div>
              </div>
            </div>

            {pressureNote && (
              <div className="p-3 rounded-xl bg-[#5EF0C2]/10 border border-[#5EF0C2]/30 text-xs text-[#5EF0C2]">
                {pressureNote}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 border-t border-white/8">
            <button
              type="button"
              onClick={handleSimulateMemoryWarning}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl text-xs font-medium bg-white/8 hover:bg-white/14 text-slate-100 transition-colors whitespace-nowrap"
            >
              <AlertTriangle className="w-3.5 h-3.5 text-amber-400" />
              Тест MemoryWarning
            </button>
            <button
              type="button"
              onClick={handleSimulateQuotaFill}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl text-xs font-semibold bg-[#5EF0C2] text-[#0B0F14] hover:bg-[#49dcb0] transition-colors whitespace-nowrap"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Тест LRU-квоты
            </button>
          </div>
        </div>
      </div>

      {/* Bottleneck Comparison Table */}
      <div className="bg-[#121821] border border-white/10 rounded-2xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-white/8 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-white">Снятые ограничения и доработки: v2.2 → v2.3</h3>
          <span className="text-xs font-mono text-slate-400 tabular-nums">{BOTTLENECK_MATRIX.length} исправлений</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-white/8 text-slate-400 bg-[#0E131B]">
                <th className="py-3 px-4 font-medium">Компонент / лимит</th>
                <th className="py-3 px-4 font-medium">Было (v2.2)</th>
                <th className="py-3 px-4 font-medium">Стало (v2.3)</th>
                <th className="py-3 px-4 font-medium text-right">Файл</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/6">
              {BOTTLENECK_MATRIX.map((row) => (
                <tr key={row.area} className="hover:bg-white/[0.02]">
                  <td className="py-3 px-4 font-medium text-slate-200">{row.area}</td>
                  <td className="py-3 px-4 text-slate-400">{row.before}</td>
                  <td className="py-3 px-4 text-[#5EF0C2]">{row.after}</td>
                  <td className="py-3 px-4 font-mono text-slate-400 text-right whitespace-nowrap">{row.file}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
