import { useState } from 'react';
import type { DatasetInspection, IssueCategory } from '../types/idri';

interface QualityHeatmapProps {
  inspection: DatasetInspection;
  onInspectCategory?: (category: IssueCategory, column: string) => void;
}

const DEFECT_CATEGORIES: Array<{ id: IssueCategory; label: string }> = [
  { id: 'missing', label: 'Missing' },
  { id: 'duplicate', label: 'Duplicate' },
  { id: 'outlier', label: 'Outlier' },
  { id: 'inconsistent', label: 'Inconsistent' },
  { id: 'invalid', label: 'Invalid' },
  { id: 'suspicious', label: 'Suspicious' },
];

function heatCellStyle(ratePct: number): string {
  if (ratePct <= 0) {
    return 'bg-slate-900/60 text-slate-500 border-white/[0.05]';
  }
  if (ratePct < 2) {
    return 'bg-blue-500/20 text-blue-200 border-blue-400/25 hover:border-blue-400/60';
  }
  if (ratePct < 6) {
    return 'bg-violet-500/30 text-violet-100 border-violet-400/35 hover:border-violet-400/70';
  }
  if (ratePct < 15) {
    return 'bg-amber-500/30 text-amber-100 border-amber-400/40 hover:border-amber-400/75';
  }
  return 'bg-rose-500/40 text-rose-100 border-rose-400/50 hover:border-rose-400/85';
}

export function QualityHeatmap({ inspection, onInspectCategory }: QualityHeatmapProps) {
  const [mode, setMode] = useState<'category' | 'segments'>('category');
  const [hoveredInfo, setHoveredInfo] = useState<string | null>(null);

  const segments = inspection.heatmapSegments ?? [];

  return (
    <div className="glass-panel rounded-xl p-6 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-base font-semibold text-white">
            Interactive Data Quality Heatmap
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            {mode === 'category'
              ? 'Defect intensity across every column and inspection class. Click any non-zero cell to inspect rows.'
              : 'Spatial defect density across contiguous row segments of the dataset.'}
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 rounded-lg bg-[#040712] border border-white/[0.1] shrink-0">
          <button
            type="button"
            onClick={() => setMode('category')}
            className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
              mode === 'category'
                ? 'bg-blue-600 text-white'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            Column × Issue Type
          </button>
          <button
            type="button"
            onClick={() => setMode('segments')}
            className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
              mode === 'segments'
                ? 'bg-blue-600 text-white'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            Row Segments × Column
          </button>
        </div>
      </div>

      {/* Interactive Status Bar + Color Scale Legend */}
      <div className="flex flex-wrap items-center justify-between gap-3 text-xs bg-white/[0.02] border border-white/[0.06] rounded-lg px-3.5 py-2">
        <div className="text-slate-300 font-mono truncate">
          {hoveredInfo || 'Hover any cell for exact defect rate · Click a defect cell to jump to flagged rows'}
        </div>
        <div className="flex items-center gap-2 text-[11px] text-slate-400 shrink-0">
          <span>0%</span>
          <span className="w-3.5 h-3.5 rounded bg-slate-900 border border-white/10" />
          <span className="w-3.5 h-3.5 rounded bg-blue-500/35 border border-blue-400/40" />
          <span className="w-3.5 h-3.5 rounded bg-violet-500/45 border border-violet-400/50" />
          <span className="w-3.5 h-3.5 rounded bg-amber-500/45 border border-amber-400/55" />
          <span className="w-3.5 h-3.5 rounded bg-rose-500/55 border border-rose-400/65" />
          <span>15%+</span>
        </div>
      </div>

      {mode === 'category' ? (
        <div className="overflow-x-auto">
          <table className="w-full border-separate border-spacing-1 text-xs">
            <thead>
              <tr className="text-slate-400">
                <th className="text-left py-2 px-2 font-medium min-w-[150px]">Column</th>
                {DEFECT_CATEGORIES.map((cat) => (
                  <th key={cat.id} className="text-center py-2 px-2 font-medium min-w-[92px]">
                    {cat.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="font-mono tabular-nums">
              {inspection.columnProfiles.map((col, colIdx) => (
                <tr key={col.name}>
                  <td className="py-1.5 px-2 font-sans font-medium text-slate-200 whitespace-nowrap">
                    {col.name}
                  </td>
                  {DEFECT_CATEGORIES.map((cat) => {
                    let count = 0;
                    if (cat.id === 'missing') count = col.missingCount;
                    else if (cat.id === 'duplicate') {
                      count =
                        colIdx === 0
                          ? Math.max(col.duplicateKeyCount, inspection.issueCounts.duplicate)
                          : col.duplicateKeyCount;
                    } else if (cat.id === 'outlier') count = col.outlierCount;
                    else if (cat.id === 'inconsistent') count = col.inconsistentCount;
                    else if (cat.id === 'invalid') count = col.invalidCount;
                    else if (cat.id === 'suspicious') count = col.suspiciousCount;

                    const rate = Number(((count / Math.max(1, col.totalCount)) * 100).toFixed(1));
                    const clickable = count > 0 && Boolean(onInspectCategory);

                    return (
                      <td key={cat.id} className="p-0">
                        <button
                          type="button"
                          disabled={!clickable}
                          onMouseEnter={() =>
                            setHoveredInfo(
                              `${col.name} · ${cat.label}: ${count} issue${count === 1 ? '' : 's'} (${rate}% of ${col.totalCount} rows)`
                            )
                          }
                          onMouseLeave={() => setHoveredInfo(null)}
                          onClick={() => clickable && onInspectCategory?.(cat.id, col.name)}
                          className={`w-full py-2 px-2 rounded-md border text-center transition-colors ${heatCellStyle(
                            rate
                          )} ${clickable ? 'cursor-pointer' : 'cursor-default'}`}
                        >
                          {count > 0 ? `${count} (${rate}%)` : '0'}
                        </button>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="overflow-x-auto">
          {segments.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-400">
              Segment heatmap unavailable for this dataset.
            </div>
          ) : (
            <table className="w-full border-separate border-spacing-1 text-xs">
              <thead>
                <tr className="text-slate-400">
                  <th className="text-left py-2 px-2 font-medium min-w-[120px]">Row Range</th>
                  {inspection.columns.map((col) => (
                    <th
                      key={col}
                      className="text-center py-2 px-2 font-medium whitespace-nowrap min-w-[90px]"
                    >
                      {col}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="font-mono tabular-nums">
                {segments.map((seg) => (
                  <tr key={seg.label}>
                    <td className="py-1.5 px-2 text-slate-300 whitespace-nowrap">{seg.label}</td>
                    {inspection.columns.map((col) => {
                      const cnt = seg.countsByColumn[col] ?? 0;
                      const rate = seg.ratesByColumn[col] ?? 0;
                      return (
                        <td key={col} className="p-0">
                          <div
                            onMouseEnter={() =>
                              setHoveredInfo(
                                `${seg.label} · ${col}: ${cnt} issue${cnt === 1 ? '' : 's'} (${rate}% cell defect density)`
                              )
                            }
                            onMouseLeave={() => setHoveredInfo(null)}
                            className={`py-2 px-2 rounded-md border text-center ${heatCellStyle(
                              rate
                            )}`}
                          >
                            {cnt > 0 ? `${cnt} (${rate}%)` : '0'}
                          </div>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </div>
  );
}
