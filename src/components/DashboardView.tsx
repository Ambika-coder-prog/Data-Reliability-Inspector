import { useMemo, useRef, useState } from 'react';
import type { ChartConfiguration } from 'chart.js';
import {
  ArrowUpRight,
  Database,
  Download,
  FileDown,
  FileSpreadsheet,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import type { SampleDatasetSpec } from '../../server/engine/samples';
import type { DashboardSummary, DatasetInspection } from '../types/idri';
import { downloadApiFile } from '../utils/download';
import type { WorkspaceTab } from './Sidebar';
import { ChartCanvas } from './ChartCanvas';

interface DashboardViewProps {
  summary: DashboardSummary;
  samples: SampleDatasetSpec[];
  activeInspection?: DatasetInspection | null;
  onNavigateTab?: (tab: WorkspaceTab) => void;
  onGoToUpload: () => void;
  onOpenInspection: (id: string, targetTab?: WorkspaceTab) => void;
  onOpenScoreAnalytics: () => void;
  onOpenDetectedIssues: () => void;
  onReinspectInspection: (id: string) => void;
  onDeleteInspection: (id: string) => void;
  onRunSample: (key: SampleDatasetSpec['key']) => void;
  isLoadingSample: string | null;
  reinspectingId: string | null;
}

export function DashboardView({
  summary,
  samples,
  activeInspection,
  onNavigateTab,
  onGoToUpload,
  onOpenInspection,
  onOpenScoreAnalytics,
  onOpenDetectedIssues,
  onReinspectInspection,
  onDeleteInspection,
  onRunSample,
  isLoadingSample,
  reinspectingId,
}: DashboardViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [historyFilter, setHistoryFilter] = useState<'all' | 'cleaned'>('all');
  const [downloadingKey, setDownloadingKey] = useState<string | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const historyRef = useRef<HTMLDivElement | null>(null);

  const filteredHistory = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return summary.history.filter((item) => {
      if (historyFilter === 'cleaned' && !item.isCleaned) return false;
      if (!q) return true;
      return (
        item.fileName.toLowerCase().includes(q) ||
        item.grade.toLowerCase().includes(q) ||
        item.fileType.toLowerCase().includes(q)
      );
    });
  }, [summary.history, historyFilter, searchQuery]);

  const scrollToHistory = (filter: 'all' | 'cleaned') => {
    setHistoryFilter(filter);
    setTimeout(() => {
      historyRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 30);
  };

  const handleQuickDownload = async (key: string, url: string, fallbackName: string) => {
    setDownloadError(null);
    setDownloadingKey(key);
    try {
      await downloadApiFile(url, fallbackName);
    } catch (err) {
      setDownloadError(err instanceof Error ? err.message : 'Download failed.');
    } finally {
      setDownloadingKey(null);
    }
  };

  const trendChartConfig = useMemo<ChartConfiguration>(() => {
    const recent = [...summary.history].slice(0, 8).reverse();
    return {
      type: 'bar',
      data: {
        labels: recent.map((r) =>
          r.fileName.length > 18 ? `${r.fileName.slice(0, 16)}…` : r.fileName
        ),
        datasets: [
          {
            label: 'Reliability Score',
            data: recent.map((r) => r.reliabilityScore),
            backgroundColor: recent.map((r) =>
              r.reliabilityScore >= 80
                ? 'rgba(59, 130, 246, 0.78)'
                : r.reliabilityScore >= 60
                ? 'rgba(139, 92, 246, 0.78)'
                : 'rgba(244, 63, 94, 0.78)'
            ),
            borderColor: recent.map((r) =>
              r.reliabilityScore >= 80
                ? '#60a5fa'
                : r.reliabilityScore >= 60
                ? '#a78bfa'
                : '#fb7185'
            ),
            borderWidth: 1,
            borderRadius: 6,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: '#0f172a',
            titleColor: '#f8fafc',
            bodyColor: '#cbd5e1',
            borderColor: 'rgba(148,163,184,0.2)',
            borderWidth: 1,
          },
        },
        scales: {
          y: {
            min: 0,
            max: 100,
            grid: { color: 'rgba(148, 163, 184, 0.08)' },
            ticks: { color: '#94a3b8', font: { family: 'JetBrains Mono', size: 11 } },
          },
          x: {
            grid: { display: false },
            ticks: { color: '#94a3b8', font: { size: 11 } },
          },
        },
      },
    };
  }, [summary.history]);

  return (
    <div className="space-y-6">
      {/* Header row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-white">
            Inspection Overview
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Monitor dataset reliability scores, anomaly volume, and recent audit history.
          </p>
        </div>
        <button
          type="button"
          onClick={onGoToUpload}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-semibold text-white bg-gradient-to-r from-blue-600 to-violet-600 hover:from-blue-500 hover:to-violet-500 transition-all whitespace-nowrap shrink-0 cursor-pointer"
        >
          <UploadCloud className="w-4 h-4" />
          <span>Inspect New Dataset</span>
        </button>
      </div>

      {/* Active Dataset Quick Resume Bar */}
      {activeInspection && onNavigateTab && (
        <div className="glass-panel rounded-xl px-5 py-3.5 border border-blue-400/25 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
            <span className="text-blue-400 font-semibold">Active Dataset:</span>
            <span className="font-mono text-white font-medium">{activeInspection.fileName}</span>
            <span className="text-slate-400 tabular-nums">
              Score {activeInspection.reliability.overallScore}/100 ·{' '}
              {activeInspection.issueCounts.total} issues
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onNavigateTab('analytics')}
              className="px-3 py-1.5 rounded-md text-xs font-medium text-blue-300 bg-blue-500/10 border border-blue-400/25 hover:bg-blue-500/20 transition-colors cursor-pointer"
            >
              Analytics
            </button>
            <button
              type="button"
              onClick={() => onNavigateTab('rows')}
              className="px-3 py-1.5 rounded-md text-xs font-medium text-slate-200 border border-white/15 hover:bg-white/[0.08] transition-colors cursor-pointer"
            >
              Problematic Rows ({activeInspection.totalProblematicRows})
            </button>
            <button
              type="button"
              onClick={() => onNavigateTab('recommendations')}
              className="px-3 py-1.5 rounded-md text-xs font-medium text-slate-200 border border-white/15 hover:bg-white/[0.08] transition-colors cursor-pointer"
            >
              Recommendations
            </button>
            <button
              type="button"
              onClick={() => onNavigateTab('export')}
              className="px-3 py-1.5 rounded-md text-xs font-medium text-slate-200 border border-white/15 hover:bg-white/[0.08] transition-colors cursor-pointer"
            >
              Export Center
            </button>
          </div>
        </div>
      )}

      {/* KPI Grid — All 4 cards are interactive and synchronized with real inspection history */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={() => scrollToHistory('all')}
          className={`glass-panel glass-panel-hover rounded-xl p-5 text-left transition-all cursor-pointer group focus-visible:outline-2 focus-visible:outline-blue-400 ${
            historyFilter === 'all' && summary.totalDatasets > 0
              ? 'border-white/[0.14]'
              : ''
          }`}
        >
          <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
            <span>Total Datasets Inspected</span>
            <ArrowUpRight className="w-3.5 h-3.5 text-slate-500 group-hover:text-blue-400 transition-colors shrink-0" />
          </div>
          <div className="mt-2 font-display text-3xl font-bold text-white tabular-nums">
            {summary.totalDatasets.toLocaleString()}
          </div>
          <div className="mt-1.5 text-xs text-slate-400">
            Unique datasets · View history
          </div>
        </button>

        <button
          type="button"
          onClick={onOpenScoreAnalytics}
          className="glass-panel glass-panel-hover rounded-xl p-5 text-left transition-all cursor-pointer group focus-visible:outline-2 focus-visible:outline-blue-400"
        >
          <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
            <span>Average Reliability Score</span>
            <ArrowUpRight className="w-3.5 h-3.5 text-slate-500 group-hover:text-blue-400 transition-colors shrink-0" />
          </div>
          <div className="mt-2 flex items-baseline gap-1.5">
            <span className="font-display text-3xl font-bold text-blue-400 tabular-nums">
              {summary.totalDatasets > 0 ? `${summary.averageReliabilityScore}%` : '—'}
            </span>
          </div>
          <div className="mt-1.5 text-xs text-slate-400">
            Latest scores avg · Open analytics
          </div>
        </button>

        <button
          type="button"
          onClick={onOpenDetectedIssues}
          className="glass-panel glass-panel-hover rounded-xl p-5 text-left transition-all cursor-pointer group focus-visible:outline-2 focus-visible:outline-blue-400"
        >
          <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
            <span>Total Detected Issues</span>
            <ArrowUpRight className="w-3.5 h-3.5 text-slate-500 group-hover:text-violet-400 transition-colors shrink-0" />
          </div>
          <div className="mt-2 font-display text-3xl font-bold text-violet-400 tabular-nums">
            {summary.totalIssuesDetected.toLocaleString()}
          </div>
          <div className="mt-1.5 text-xs text-slate-400">
            Across 6 dimensions · Inspect rows
          </div>
        </button>

        <button
          type="button"
          onClick={() => scrollToHistory('cleaned')}
          className={`glass-panel glass-panel-hover rounded-xl p-5 text-left transition-all cursor-pointer group focus-visible:outline-2 focus-visible:outline-emerald-400 ${
            historyFilter === 'cleaned' ? 'border-emerald-400/45 bg-emerald-500/[0.05]' : ''
          }`}
        >
          <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
            <span>Cleaned Datasets</span>
            <ArrowUpRight className="w-3.5 h-3.5 text-slate-500 group-hover:text-emerald-400 transition-colors shrink-0" />
          </div>
          <div className="mt-2 font-display text-3xl font-bold text-emerald-400 tabular-nums">
            {summary.cleanedDatasetsCount.toLocaleString()}
          </div>
          <div className="mt-1.5 text-xs text-slate-400">
            Cleaned &amp; saved · View downloads
          </div>
        </button>
      </div>

      {/* Chart + Quick Benchmark Samples */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 glass-panel rounded-xl p-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="font-display text-base font-semibold text-white">
                Reliability Score Comparison
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Recent dataset health scores (0–100 scale)
              </p>
            </div>
          </div>
          {summary.history.length > 0 ? (
            <ChartCanvas
              config={trendChartConfig}
              height={235}
              ariaLabel="Bar chart comparing reliability scores across inspected datasets"
            />
          ) : (
            <div className="h-[235px] flex flex-col items-center justify-center text-center border border-dashed border-white/[0.1] rounded-lg px-6">
              <Database className="w-8 h-8 text-slate-500 mb-2" />
              <p className="text-sm text-slate-300 font-medium">No datasets inspected yet</p>
              <p className="text-xs text-slate-400 mt-1 max-w-sm">
                Upload your own CSV or Excel file, or run one of the sample datasets on the right to
                generate live analytics.
              </p>
            </div>
          )}
        </div>

        <div className="lg:col-span-5 glass-panel rounded-xl p-6 flex flex-col justify-between">
          <div>
            <h2 className="font-display text-base font-semibold text-white">
              Quick Benchmark Datasets
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Generate a real raw CSV and run the full inspection pipeline in one click.
            </p>
            <div className="mt-4 space-y-3">
              {samples.map((s) => (
                <div
                  key={s.key}
                  className="p-3.5 rounded-lg border border-white/[0.08] bg-white/[0.02] hover:border-blue-400/30 transition-colors flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-white truncate">{s.name}</div>
                    <div className="text-xs text-slate-400 mt-0.5 tabular-nums">
                      {s.rows} rows · {s.columns} columns · {s.fileName}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onRunSample(s.key)}
                    disabled={isLoadingSample !== null}
                    className="px-3 py-1.5 rounded-md text-xs font-medium text-blue-300 border border-blue-400/30 bg-blue-500/10 hover:bg-blue-500/20 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                  >
                    {isLoadingSample === s.key ? 'Running…' : 'Inspect'}
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Recent Inspection History */}
      <div
        id="inspection-history"
        ref={historyRef}
        className="glass-panel rounded-xl overflow-hidden scroll-mt-20"
      >
        <div className="p-5 border-b border-white/[0.08] flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-semibold text-white">
              {historyFilter === 'cleaned'
                ? 'Cleaned Datasets & Download Options'
                : 'Recent Inspection History'}
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              {historyFilter === 'cleaned'
                ? 'Download cleaned CSV, Excel (.xlsx), or PDF inspection reports for remediated datasets.'
                : 'Select any inspected dataset to explore column diagnostics, anomalies, and cleaning.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1 p-1 rounded-lg bg-[#040712] border border-white/[0.1]">
              <button
                type="button"
                onClick={() => setHistoryFilter('all')}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer tabular-nums ${
                  historyFilter === 'all'
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                All Datasets ({summary.totalDatasets})
              </button>
              <button
                type="button"
                onClick={() => setHistoryFilter('cleaned')}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer tabular-nums ${
                  historyFilter === 'cleaned'
                    ? 'bg-emerald-600 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Cleaned ({summary.cleanedDatasetsCount})
              </button>
            </div>

            <div className="relative w-full sm:w-56">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter by file or grade…"
                aria-label="Filter inspection history"
                className="w-full pl-9 pr-3 py-2 text-xs rounded-lg bg-[#040712]/70 border border-white/[0.1] text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-blue-400/60"
              />
            </div>
          </div>
        </div>

        {downloadError && (
          <div className="px-5 py-3 bg-rose-500/10 border-b border-rose-500/25 text-xs text-rose-200">
            {downloadError}
          </div>
        )}

        {filteredHistory.length === 0 ? (
          <div className="py-12 px-6 text-center">
            <FileSpreadsheet className="w-9 h-9 text-slate-500 mx-auto mb-3" />
            <p className="text-sm font-medium text-slate-300">
              {summary.history.length === 0
                ? 'Your inspection history is empty'
                : historyFilter === 'cleaned' && !searchQuery
                ? 'No cleaned datasets saved yet'
                : 'No datasets match your filter'}
            </p>
            <p className="text-xs text-slate-400 mt-1">
              {summary.history.length === 0
                ? 'Upload a CSV or Excel file to begin your first data reliability audit.'
                : historyFilter === 'cleaned' && !searchQuery
                ? 'Open any inspected dataset, approve cleaning recommendations, and apply fixes to see cleaned downloads here.'
                : 'Try clearing the search query or switching to All Datasets.'}
            </p>
            {summary.history.length === 0 ? (
              <button
                type="button"
                onClick={onGoToUpload}
                className="mt-4 px-4 py-2 rounded-lg text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 transition-colors cursor-pointer"
              >
                Upload First Dataset
              </button>
            ) : historyFilter === 'cleaned' ? (
              <button
                type="button"
                onClick={() => setHistoryFilter('all')}
                className="mt-4 px-4 py-2 rounded-lg text-xs font-medium text-slate-200 border border-white/15 hover:bg-white/[0.08] transition-colors cursor-pointer"
              >
                Show All Inspected Datasets
              </button>
            ) : null}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-white/[0.08] text-[11px] font-medium text-slate-400 bg-white/[0.02]">
                  <th className="py-3 px-5">Dataset</th>
                  <th className="py-3 px-4">Latest Inspection</th>
                  <th className="py-3 px-4 text-right">Shape</th>
                  <th className="py-3 px-4 text-right">Issues</th>
                  <th className="py-3 px-4 text-right">Reliability Score</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-5 text-right">Actions &amp; Downloads</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06] text-sm">
                {filteredHistory.map((item) => {
                  const scoreColor =
                    item.reliabilityScore >= 80
                      ? 'text-emerald-400'
                      : item.reliabilityScore >= 60
                      ? 'text-amber-400'
                      : 'text-rose-400';
                  const baseName = item.fileName.replace(/\.[^.]+$/, '');
                  const csvUrl = `/api/inspections/${encodeURIComponent(item.id)}/export/csv?variant=cleaned`;
                  const xlsxUrl = `/api/inspections/${encodeURIComponent(item.id)}/export/xlsx`;
                  const pdfUrl = `/api/inspections/${encodeURIComponent(item.id)}/export/report?format=pdf`;

                  return (
                    <tr
                      key={item.id}
                      className="hover:bg-white/[0.03] transition-colors"
                    >
                      <td className="py-3.5 px-5">
                        <button
                          type="button"
                          onClick={() => onOpenInspection(item.id, 'analytics')}
                          className="text-left font-medium text-white hover:text-blue-400 transition-colors cursor-pointer"
                        >
                          {item.fileName}
                        </button>
                        <div className="text-xs text-slate-500 font-mono">
                          {item.fileType.toUpperCase()} · {(item.fileSizeBytes / 1024).toFixed(1)} KB
                          {item.runCount && item.runCount > 1 ? ` · ${item.runCount} runs` : ''}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-xs text-slate-400 tabular-nums whitespace-nowrap">
                        {new Date(item.cleanedAt || item.inspectedAt).toLocaleString()}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono text-xs text-slate-300 tabular-nums whitespace-nowrap">
                        {item.rowCount.toLocaleString()} × {item.columnCount}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono text-xs text-slate-200 tabular-nums">
                        {item.totalIssues.toLocaleString()}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                        <span className={`font-semibold ${scoreColor}`}>
                          {item.reliabilityScore}%
                        </span>
                        <span className="ml-2 text-xs text-slate-400">{item.grade}</span>
                      </td>
                      <td className="py-3.5 px-4 text-xs whitespace-nowrap">
                        {item.isCleaned ? (
                          <span className="inline-flex items-center gap-1.5 text-emerald-400">
                            <ShieldCheck className="w-3.5 h-3.5" />
                            <span>
                              Cleaned
                              {item.baselineScore !== undefined
                                ? ` (from ${item.baselineScore}%)`
                                : ''}
                            </span>
                          </span>
                        ) : (
                          <span className="text-slate-400">Inspected</span>
                        )}
                      </td>
                      <td className="py-3.5 px-5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {item.isCleaned && (
                            <>
                              <button
                                type="button"
                                disabled={downloadingKey !== null}
                                onClick={() =>
                                  void handleQuickDownload(
                                    `${item.id}-csv`,
                                    csvUrl,
                                    `${baseName}_cleaned.csv`
                                  )
                                }
                                title="Download Cleaned CSV"
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium text-emerald-300 bg-emerald-500/10 border border-emerald-400/25 hover:bg-emerald-500/20 transition-colors cursor-pointer disabled:opacity-50"
                              >
                                <Download className="w-3 h-3" />
                                <span>CSV</span>
                              </button>
                              <button
                                type="button"
                                disabled={downloadingKey !== null}
                                onClick={() =>
                                  void handleQuickDownload(
                                    `${item.id}-xlsx`,
                                    xlsxUrl,
                                    `${baseName}_cleaned.xlsx`
                                  )
                                }
                                title="Download Cleaned Excel"
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium text-slate-200 bg-white/[0.05] border border-white/15 hover:bg-white/[0.12] transition-colors cursor-pointer disabled:opacity-50"
                              >
                                <FileSpreadsheet className="w-3 h-3 text-blue-400" />
                                <span>Excel</span>
                              </button>
                              <button
                                type="button"
                                disabled={downloadingKey !== null}
                                onClick={() =>
                                  void handleQuickDownload(
                                    `${item.id}-pdf`,
                                    pdfUrl,
                                    `${baseName}_inspection_report.pdf`
                                  )
                                }
                                title="Download PDF Audit Report"
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium text-slate-200 bg-white/[0.05] border border-white/15 hover:bg-white/[0.12] transition-colors cursor-pointer disabled:opacity-50"
                              >
                                <FileDown className="w-3 h-3 text-violet-400" />
                                <span>PDF</span>
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            disabled={reinspectingId === item.id}
                            onClick={() => onReinspectInspection(item.id)}
                            title="Re-run inspection on this dataset"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium text-slate-300 border border-white/10 hover:text-white hover:bg-white/[0.06] transition-colors cursor-pointer disabled:opacity-50"
                          >
                            <RefreshCw
                              className={`w-3 h-3 ${
                                reinspectingId === item.id ? 'animate-spin' : ''
                              }`}
                            />
                            <span>{reinspectingId === item.id ? 'Running…' : 'Re-run'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onOpenInspection(item.id, 'analytics')}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md text-xs font-medium text-blue-300 bg-blue-500/10 border border-blue-400/25 hover:bg-blue-500/20 transition-colors cursor-pointer"
                          >
                            <span>Open</span>
                            <ArrowUpRight className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteInspection(item.id)}
                            aria-label={`Delete ${item.fileName}`}
                            className="p-1.5 rounded-md text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
