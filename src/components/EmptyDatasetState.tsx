import {
  AlertTriangle,
  ArrowLeft,
  ArrowUpRight,
  BarChart3,
  Download,
  FileSpreadsheet,
  Sparkles,
  UploadCloud,
} from 'lucide-react';
import type { InspectionListItem } from '../types/idri';
import type { WorkspaceTab } from './Sidebar';

interface EmptyDatasetStateProps {
  tab: Extract<WorkspaceTab, 'analytics' | 'rows' | 'recommendations' | 'export'>;
  history: InspectionListItem[];
  onGoToUpload: () => void;
  onGoToDashboard: () => void;
  onGoBack?: () => void;
  onSelectInspection: (id: string) => void;
}

const TAB_DETAILS: Record<
  EmptyDatasetStateProps['tab'],
  { title: string; subtitle: string; icon: typeof BarChart3 }
> = {
  analytics: {
    title: 'Analytics Requires an Inspected Dataset',
    subtitle:
      'No dataset is currently selected. Upload a CSV or Excel file to inspect completeness, uniqueness, validity, consistency, anomaly scores, interactive charts, and the quality heatmap.',
    icon: BarChart3,
  },
  rows: {
    title: 'Problematic Rows Inspector',
    subtitle:
      'No dataset has been uploaded yet. Upload a CSV or Excel file (or select a recent inspection below) to review exact flagged row numbers, column defects, incorrect values, and filter by issue type.',
    icon: AlertTriangle,
  },
  recommendations: {
    title: 'Smart Cleaning Recommendations',
    subtitle:
      'No dataset is currently loaded. Upload a dataset first so IDRI can explain detected data quality issues and generate suggested cleaning operations for you to approve or reject.',
    icon: Sparkles,
  },
  export: {
    title: 'Export Center',
    subtitle:
      'No inspected dataset is active yet. Upload and inspect a CSV or Excel dataset first to download cleaned CSV, Excel (.xlsx), or PDF inspection audit reports.',
    icon: Download,
  },
};

export function EmptyDatasetState({
  tab,
  history,
  onGoToUpload,
  onGoToDashboard,
  onGoBack,
  onSelectInspection,
}: EmptyDatasetStateProps) {
  const info = TAB_DETAILS[tab];
  const Icon = info.icon;

  return (
    <div className="space-y-6">
      <div className="glass-panel rounded-2xl p-8 sm:p-10 text-center max-w-2xl mx-auto">
        <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-blue-500/20 to-violet-500/20 border border-blue-400/25 flex items-center justify-center mx-auto mb-5 text-blue-400">
          <Icon className="w-7 h-7" />
        </div>

        <h1 className="font-display text-2xl font-bold text-white">{info.title}</h1>
        <p className="mt-3 text-sm text-slate-300 leading-relaxed max-w-lg mx-auto">
          {info.subtitle}
        </p>

        <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={onGoToUpload}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-semibold text-white bg-gradient-to-r from-blue-600 to-violet-600 hover:from-blue-500 hover:to-violet-500 transition-all cursor-pointer"
          >
            <UploadCloud className="w-4 h-4" />
            <span>Upload Dataset</span>
          </button>

          <button
            type="button"
            onClick={onGoToDashboard}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-medium text-slate-200 border border-white/15 bg-white/[0.03] hover:bg-white/[0.08] transition-colors cursor-pointer"
          >
            <span>Back to Dashboard</span>
          </button>

          {onGoBack && (
            <button
              type="button"
              onClick={onGoBack}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg text-sm font-medium text-slate-400 hover:text-white transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Previous Page</span>
            </button>
          )}
        </div>
      </div>

      {history.length > 0 && (
        <div className="glass-panel rounded-xl p-6 max-w-2xl mx-auto">
          <h2 className="font-display text-base font-semibold text-white">
            Or Open a Previously Inspected Dataset
          </h2>
          <p className="text-xs text-slate-400 mt-0.5 mb-4">
            Select any inspection below to load its real diagnostics directly into {tab === 'rows' ? 'Problematic Rows' : tab === 'export' ? 'Export Center' : tab === 'recommendations' ? 'Recommendations' : 'Analytics'}.
          </p>
          <div className="space-y-2.5">
            {history.slice(0, 5).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectInspection(item.id)}
                className="w-full p-3.5 rounded-lg border border-white/[0.08] bg-white/[0.02] hover:border-blue-400/35 hover:bg-white/[0.04] transition-colors flex items-center justify-between gap-3 text-left cursor-pointer"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <FileSpreadsheet className="w-4 h-4 text-blue-400 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-white truncate">{item.fileName}</div>
                    <div className="text-xs text-slate-400 font-mono tabular-nums">
                      {item.rowCount.toLocaleString()} rows · {item.columnCount} cols ·{' '}
                      {item.totalIssues} issues
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <span className="font-mono text-xs font-semibold text-blue-300 tabular-nums">
                    {item.reliabilityScore}/100
                  </span>
                  <ArrowUpRight className="w-4 h-4 text-slate-400" />
                </div>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
