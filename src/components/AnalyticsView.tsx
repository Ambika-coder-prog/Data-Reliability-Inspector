import { useMemo, useState } from 'react';
import type { ChartConfiguration } from 'chart.js';
import {
  ArrowRight,
  Calculator,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileDown,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import type {
  DatasetInspection,
  IssueCategory,
  IssueSeverity,
  ValidationRuleType,
} from '../types/idri';
import { ChartCanvas } from './ChartCanvas';
import { CustomRulesPanel } from './CustomRulesPanel';
import { QualityHeatmap } from './QualityHeatmap';
import { downloadApiFile } from '../utils/download';

interface AnalyticsViewProps {
  inspection: DatasetInspection;
  onGoToRows: (initialCategory?: IssueCategory, initialSearch?: string) => void;
  onGoToRecommendations: () => void;
  onAddCustomRule: (rule: {
    name: string;
    column: string;
    ruleType: ValidationRuleType;
    min?: number;
    max?: number;
    pattern?: string;
    allowedValues?: string[];
    severity: IssueSeverity;
  }) => Promise<void>;
  onDeleteCustomRule: (ruleId: string) => Promise<void>;
  isUpdatingRules: boolean;
  onReinspect?: (id: string) => Promise<void>;
  isReinspecting?: boolean;
}

export function AnalyticsView({
  inspection,
  onGoToRows,
  onGoToRecommendations,
  onAddCustomRule,
  onDeleteCustomRule,
  isUpdatingRules,
  onReinspect,
  isReinspecting = false,
}: AnalyticsViewProps) {
  const numericCols = useMemo(
    () =>
      inspection.columnProfiles.filter(
        (c) => c.inferredType === 'numeric' && c.stats.histogram?.length
      ),
    [inspection.columnProfiles]
  );

  const [selectedHistCol, setSelectedHistCol] = useState<string>(numericCols[0]?.name ?? '');
  const [showFormula, setShowFormula] = useState(false);
  const [downloadingPdf, setDownloadingPdf] = useState(false);

  const activeHistCol =
    numericCols.find((c) => c.name === selectedHistCol) ?? numericCols[0] ?? null;

  const {
    reliability,
    issueCounts,
    columnProfiles,
    baselineReliability,
    baselineIssueCounts,
    baselineRowCount,
  } = inspection;

  const scoreDelta = baselineReliability
    ? reliability.overallScore - baselineReliability.overallScore
    : 0;

  // 1. Issue Distribution Doughnut
  const issueDistConfig = useMemo<ChartConfiguration>(() => {
    const labels = ['Missing', 'Duplicates', 'Outliers', 'Inconsistent', 'Invalid', 'Suspicious'];
    const values = [
      issueCounts.missing,
      issueCounts.duplicate,
      issueCounts.outlier,
      issueCounts.inconsistent,
      issueCounts.invalid,
      issueCounts.suspicious,
    ];
    const hasIssues = values.some((v) => v > 0);
    return {
      type: 'doughnut',
      data: {
        labels: hasIssues ? labels : ['Clean Cells'],
        datasets: [
          {
            data: hasIssues ? values : [100],
            backgroundColor: hasIssues
              ? [
                  'rgba(59, 130, 246, 0.85)',
                  'rgba(139, 92, 246, 0.85)',
                  'rgba(245, 158, 11, 0.85)',
                  'rgba(6, 182, 212, 0.85)',
                  'rgba(244, 63, 94, 0.85)',
                  'rgba(217, 70, 239, 0.85)',
                ]
              : ['rgba(16, 185, 129, 0.85)'],
            borderColor: '#070b18',
            borderWidth: 2,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: '64%',
        plugins: {
          legend: {
            position: 'right',
            labels: {
              color: '#cbd5e1',
              boxWidth: 12,
              padding: 14,
              font: { size: 12 },
            },
          },
          tooltip: {
            backgroundColor: '#0f172a',
            titleColor: '#f8fafc',
            bodyColor: '#cbd5e1',
          },
        },
      },
    };
  }, [issueCounts]);

  // 2. Column-Wise Quality Bar Chart
  const columnQualityConfig = useMemo<ChartConfiguration>(() => {
    return {
      type: 'bar',
      data: {
        labels: columnProfiles.map((c) =>
          c.name.length > 18 ? `${c.name.slice(0, 16)}…` : c.name
        ),
        datasets: [
          {
            label: 'Quality Score',
            data: columnProfiles.map((c) => c.qualityScore),
            backgroundColor: columnProfiles.map((c) =>
              c.qualityScore >= 85
                ? 'rgba(59, 130, 246, 0.82)'
                : c.qualityScore >= 65
                ? 'rgba(139, 92, 246, 0.82)'
                : 'rgba(244, 63, 94, 0.82)'
            ),
            borderRadius: 5,
          },
        ],
      },
      options: {
        indexAxis: 'y',
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: '#0f172a',
            titleColor: '#f8fafc',
            bodyColor: '#cbd5e1',
          },
        },
        scales: {
          x: {
            min: 0,
            max: 100,
            grid: { color: 'rgba(148, 163, 184, 0.08)' },
            ticks: { color: '#94a3b8', font: { family: 'JetBrains Mono', size: 11 } },
          },
          y: {
            grid: { display: false },
            ticks: { color: '#cbd5e1', font: { size: 11 } },
          },
        },
      },
    };
  }, [columnProfiles]);

  // 3. 5-Dimension Reliability Radar
  const radarConfig = useMemo<ChartConfiguration>(() => {
    return {
      type: 'radar',
      data: {
        labels: ['Completeness', 'Uniqueness', 'Validity', 'Consistency', 'Anomaly Integrity'],
        datasets: [
          {
            label: 'Current Dataset',
            data: [
              reliability.completeness,
              reliability.uniqueness,
              reliability.validity,
              reliability.consistency,
              reliability.anomalyIntegrity,
            ],
            backgroundColor: 'rgba(59, 130, 246, 0.22)',
            borderColor: '#60a5fa',
            pointBackgroundColor: '#a78bfa',
            borderWidth: 2,
          },
          ...(baselineReliability
            ? [
                {
                  label: 'Original Baseline',
                  data: [
                    baselineReliability.completeness,
                    baselineReliability.uniqueness,
                    baselineReliability.validity,
                    baselineReliability.consistency,
                    baselineReliability.anomalyIntegrity,
                  ],
                  backgroundColor: 'rgba(148, 163, 184, 0.08)',
                  borderColor: 'rgba(148, 163, 184, 0.5)',
                  borderDash: [4, 4],
                  pointRadius: 2,
                  borderWidth: 1.5,
                },
              ]
            : []),
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: {
            position: 'bottom',
            labels: { color: '#cbd5e1', boxWidth: 12, font: { size: 11 } },
          },
        },
        scales: {
          r: {
            min: 0,
            max: 100,
            angleLines: { color: 'rgba(148, 163, 184, 0.14)' },
            grid: { color: 'rgba(148, 163, 184, 0.14)' },
            pointLabels: { color: '#cbd5e1', font: { size: 11 } },
            ticks: { display: false, stepSize: 25 },
          },
        },
      },
    };
  }, [reliability, baselineReliability]);

  // 4. Numeric Distribution & Outlier Bins
  const histogramConfig = useMemo<ChartConfiguration>(() => {
    const bins = activeHistCol?.stats.histogram ?? [];
    return {
      type: 'bar',
      data: {
        labels: bins.map((b) => b.bin),
        datasets: [
          {
            label: 'Row Count',
            data: bins.map((b) => b.count),
            backgroundColor: bins.map((b) =>
              b.isOutlierBin ? 'rgba(244, 63, 94, 0.8)' : 'rgba(139, 92, 246, 0.78)'
            ),
            borderRadius: 4,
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
          },
        },
        scales: {
          y: {
            grid: { color: 'rgba(148, 163, 184, 0.08)' },
            ticks: { color: '#94a3b8', font: { family: 'JetBrains Mono', size: 11 } },
          },
          x: {
            grid: { display: false },
            ticks: { color: '#94a3b8', font: { family: 'JetBrains Mono', size: 10 } },
          },
        },
      },
    };
  }, [activeHistCol]);

  // 5. Before vs After Cleaning Issues Comparison Chart
  const beforeAfterConfig = useMemo<ChartConfiguration | null>(() => {
    if (!inspection.isCleaned || !baselineIssueCounts) return null;
    return {
      type: 'bar',
      data: {
        labels: ['Missing', 'Duplicates', 'Outliers', 'Inconsistent', 'Invalid', 'Suspicious'],
        datasets: [
          {
            label: 'Before Cleaning (Original)',
            data: [
              baselineIssueCounts.missing,
              baselineIssueCounts.duplicate,
              baselineIssueCounts.outlier,
              baselineIssueCounts.inconsistent,
              baselineIssueCounts.invalid,
              baselineIssueCounts.suspicious,
            ],
            backgroundColor: 'rgba(148, 163, 184, 0.45)',
            borderRadius: 4,
          },
          {
            label: 'After Cleaning',
            data: [
              issueCounts.missing,
              issueCounts.duplicate,
              issueCounts.outlier,
              issueCounts.inconsistent,
              issueCounts.invalid,
              issueCounts.suspicious,
            ],
            backgroundColor: 'rgba(59, 130, 246, 0.85)',
            borderRadius: 4,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: {
            position: 'bottom',
            labels: { color: '#cbd5e1', boxWidth: 12, font: { size: 11 } },
          },
          tooltip: {
            backgroundColor: '#0f172a',
            titleColor: '#f8fafc',
            bodyColor: '#cbd5e1',
          },
        },
        scales: {
          y: {
            beginAtZero: true,
            grid: { color: 'rgba(148, 163, 184, 0.08)' },
            ticks: { color: '#94a3b8', font: { family: 'JetBrains Mono', size: 11 } },
          },
          x: {
            grid: { display: false },
            ticks: { color: '#cbd5e1', font: { size: 11 } },
          },
        },
      },
    };
  }, [inspection.isCleaned, baselineIssueCounts, issueCounts]);

  const scoreAccent =
    reliability.overallScore >= 85
      ? 'text-emerald-400'
      : reliability.overallScore >= 65
      ? 'text-blue-400'
      : 'text-rose-400';

  const pdfReportUrl = `/api/inspections/${encodeURIComponent(inspection.id)}/export/report?format=pdf`;
  const baseFileName = inspection.fileName.replace(/\.[^.]+$/, '');

  const handleDownloadPdf = async () => {
    setDownloadingPdf(true);
    try {
      await downloadApiFile(pdfReportUrl, `${baseFileName}_inspection_report.pdf`);
    } finally {
      setDownloadingPdf(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Dataset Header & Action Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="text-xs text-blue-400 font-medium">
            Dataset Analytics · {inspection.fileType.toUpperCase()} ·{' '}
            {inspection.rowCount.toLocaleString()} rows × {inspection.columnCount} columns
          </div>
          <h1 className="font-display text-2xl font-bold text-white mt-1">
            {inspection.fileName}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {onReinspect && (
            <button
              type="button"
              disabled={isReinspecting}
              onClick={() => void onReinspect(inspection.id)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50 ${
                inspection.hasPendingReinspection
                  ? 'border-amber-400/50 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25'
                  : 'text-slate-200 border-white/15 bg-white/[0.03] hover:bg-white/[0.08]'
              }`}
            >
              <RefreshCw
                className={`w-3.5 h-3.5 text-blue-400 ${isReinspecting ? 'animate-spin' : ''}`}
              />
              <span>{isReinspecting ? 'Re-inspecting…' : 'Re-run Inspection'}</span>
            </button>
          )}
          <button
            type="button"
            disabled={downloadingPdf}
            onClick={() => void handleDownloadPdf()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium text-slate-200 border border-white/15 bg-white/[0.03] hover:bg-white/[0.08] transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
          >
            <FileDown className="w-3.5 h-3.5 text-blue-400" />
            <span>{downloadingPdf ? 'Generating PDF…' : 'PDF Report'}</span>
          </button>
          <button
            type="button"
            onClick={() => onGoToRows()}
            className="px-4 py-2 rounded-lg text-xs font-medium text-slate-200 border border-white/15 bg-white/[0.03] hover:bg-white/[0.08] transition-colors whitespace-nowrap cursor-pointer"
          >
            Inspect {inspection.totalProblematicRows} Flagged Rows
          </button>
          <button
            type="button"
            onClick={onGoToRecommendations}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold text-white bg-gradient-to-r from-blue-600 to-violet-600 hover:from-blue-500 hover:to-violet-500 transition-all whitespace-nowrap cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Review {inspection.recommendations.length} Recommendations</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Hero Reliability Score + 5 Dimensions */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-4 glass-panel rounded-2xl p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <div className="text-xs text-slate-400">Overall Reliability Score</div>
              <button
                type="button"
                onClick={() => setShowFormula((v) => !v)}
                className="inline-flex items-center gap-1 text-[11px] text-blue-400 hover:text-blue-300 cursor-pointer"
              >
                <Calculator className="w-3 h-3" />
                <span>{showFormula ? 'Hide Formula' : 'Score Formula'}</span>
                {showFormula ? (
                  <ChevronUp className="w-3 h-3" />
                ) : (
                  <ChevronDown className="w-3 h-3" />
                )}
              </button>
            </div>
            <div className="mt-3 flex items-baseline gap-2">
              <span className={`font-display text-5xl font-bold tabular-nums ${scoreAccent}`}>
                {reliability.overallScore}
              </span>
              <span className="text-lg text-slate-400 tabular-nums">/ 100</span>
            </div>
            <div className="mt-2 flex items-center gap-3 text-sm">
              <span className="font-semibold text-white">{reliability.grade}</span>
              {inspection.isCleaned && baselineReliability && (
                <span className="inline-flex items-center gap-1 text-xs text-emerald-400 font-mono tabular-nums">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {scoreDelta >= 0 ? `+${scoreDelta}` : scoreDelta} pts from baseline (
                  {baselineReliability.overallScore})
                </span>
              )}
            </div>
          </div>

          <div className="mt-6 pt-4 border-t border-white/[0.08] grid grid-cols-3 gap-3 text-xs">
            <div>
              <div className="text-slate-400">Issues Found</div>
              <div className="mt-1 font-mono font-semibold text-white tabular-nums">
                {issueCounts.total.toLocaleString()}
              </div>
            </div>
            <div>
              <div className="text-slate-400">Flagged Rows</div>
              <div className="mt-1 font-mono font-semibold text-white tabular-nums">
                {inspection.totalProblematicRows.toLocaleString()}
              </div>
            </div>
            <div>
              <div className="text-slate-400">Clean Rate</div>
              <div className="mt-1 font-mono font-semibold text-blue-400 tabular-nums">
                {Math.max(
                  0,
                  Math.round(
                    ((inspection.rowCount - inspection.totalProblematicRows) /
                      Math.max(1, inspection.rowCount)) *
                      100
                  )
                )}
                %
              </div>
            </div>
          </div>
        </div>

        <div className="lg:col-span-8 glass-panel rounded-2xl p-6 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-5 gap-4 items-center">
          {[
            { label: 'Completeness', val: reliability.completeness, desc: 'Non-missing cells (24%)' },
            { label: 'Uniqueness', val: reliability.uniqueness, desc: 'Duplicate-free rows (20%)' },
            { label: 'Validity', val: reliability.validity, desc: 'Rules & domain (22%)' },
            { label: 'Consistency', val: reliability.consistency, desc: 'Type & format (14%)' },
            { label: 'Anomaly-Free', val: reliability.anomalyIntegrity, desc: 'Outliers & runs (20%)' },
          ].map((dim) => (
            <div
              key={dim.label}
              className="p-4 rounded-xl bg-white/[0.02] border border-white/[0.07] flex flex-col justify-between h-full"
            >
              <div className="text-xs text-slate-400">{dim.label}</div>
              <div className="mt-2 font-display text-2xl font-bold text-white tabular-nums">
                {dim.val}%
              </div>
              <div className="mt-3 w-full h-1.5 rounded-full bg-slate-800 overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-blue-500 to-violet-500"
                  style={{ width: `${dim.val}%` }}
                />
              </div>
              <div className="mt-2 text-[11px] text-slate-500">{dim.desc}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Transparent Score Calculation Formula Breakdown */}
      {showFormula && reliability.formulaBreakdown && (
        <div className="glass-panel rounded-xl overflow-hidden">
          <div className="p-5 border-b border-white/[0.08] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-semibold text-white">
                Transparent Reliability Score Calculation
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Formula: Subscore = max(0, 100 × (1 − DefectRate × SensitivityMultiplier)) · Total = Σ (Subscore × Weight)
              </p>
            </div>
            <div className="font-mono text-sm font-semibold text-blue-300 tabular-nums">
              Computed Total: {reliability.overallScore}/100
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-white/[0.08] text-slate-400 bg-white/[0.02]">
                  <th className="py-3 px-5">Dimension</th>
                  <th className="py-3 px-3 text-right">Weight</th>
                  <th className="py-3 px-3">Observed Defects</th>
                  <th className="py-3 px-3 text-right">Defect Rate</th>
                  <th className="py-3 px-3 text-right">Multiplier</th>
                  <th className="py-3 px-3 text-right">Subscore</th>
                  <th className="py-3 px-5 text-right">Weighted Points</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06] font-mono tabular-nums">
                {reliability.formulaBreakdown.map((f) => (
                  <tr key={f.dimension} className="hover:bg-white/[0.03]">
                    <td className="py-2.5 px-5 font-sans font-medium text-white">{f.dimension}</td>
                    <td className="py-2.5 px-3 text-right text-slate-300">{f.weightPct}%</td>
                    <td className="py-2.5 px-3 font-sans text-slate-300">{f.rawMetricLabel}</td>
                    <td className="py-2.5 px-3 text-right text-amber-300">{f.defectRatePct}%</td>
                    <td className="py-2.5 px-3 text-right text-slate-400">{f.penaltyMultiplier}×</td>
                    <td className="py-2.5 px-3 text-right text-slate-200">{f.subscore}/100</td>
                    <td className="py-2.5 px-5 text-right text-blue-300 font-semibold">
                      +{f.weightedContribution.toFixed(2)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Before and After Data Quality Comparison (shown once cleaned) */}
      {inspection.isCleaned && baselineReliability && baselineIssueCounts && beforeAfterConfig && (
        <div className="glass-panel rounded-xl p-6 space-y-5 border border-emerald-500/25">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-semibold text-white">
                Before vs. After Data Quality Comparison
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Direct comparison between the untouched original dataset and the cleaned working copy
              </p>
            </div>
            <div className="text-xs font-mono text-emerald-400 tabular-nums">
              Net Score Gain: {scoreDelta >= 0 ? `+${scoreDelta}` : scoreDelta} pts
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3.5 text-xs">
            <div className="p-3.5 rounded-lg bg-white/[0.02] border border-white/[0.07]">
              <div className="text-slate-400">Reliability Score</div>
              <div className="mt-1.5 font-mono text-base font-bold text-white tabular-nums">
                {baselineReliability.overallScore}% →{' '}
                <span className="text-emerald-400">{reliability.overallScore}%</span>
              </div>
            </div>
            <div className="p-3.5 rounded-lg bg-white/[0.02] border border-white/[0.07]">
              <div className="text-slate-400">Total Issues</div>
              <div className="mt-1.5 font-mono text-base font-bold text-white tabular-nums">
                {baselineIssueCounts.total} →{' '}
                <span className="text-blue-400">{issueCounts.total}</span>
              </div>
            </div>
            <div className="p-3.5 rounded-lg bg-white/[0.02] border border-white/[0.07]">
              <div className="text-slate-400">Missing Values</div>
              <div className="mt-1.5 font-mono text-base font-bold text-white tabular-nums">
                {baselineIssueCounts.missing} →{' '}
                <span className="text-blue-400">{issueCounts.missing}</span>
              </div>
            </div>
            <div className="p-3.5 rounded-lg bg-white/[0.02] border border-white/[0.07]">
              <div className="text-slate-400">Duplicates</div>
              <div className="mt-1.5 font-mono text-base font-bold text-white tabular-nums">
                {baselineIssueCounts.duplicate} →{' '}
                <span className="text-violet-400">{issueCounts.duplicate}</span>
              </div>
            </div>
            <div className="p-3.5 rounded-lg bg-white/[0.02] border border-white/[0.07]">
              <div className="text-slate-400">Invalid Values</div>
              <div className="mt-1.5 font-mono text-base font-bold text-white tabular-nums">
                {baselineIssueCounts.invalid} →{' '}
                <span className="text-rose-300">{issueCounts.invalid}</span>
              </div>
            </div>
            <div className="p-3.5 rounded-lg bg-white/[0.02] border border-white/[0.07]">
              <div className="text-slate-400">Clean Rate</div>
              <div className="mt-1.5 font-mono text-base font-bold text-white tabular-nums">
                {Math.max(
                  0,
                  Math.round(
                    (((baselineRowCount ?? inspection.rowCount) -
                      (inspection.baselineProblematicRowsCount ??
                        inspection.totalProblematicRows)) /
                      Math.max(1, baselineRowCount ?? inspection.rowCount)) *
                      100
                  )
                )}
                % →{' '}
                <span className="text-emerald-400">
                  {Math.max(
                    0,
                    Math.round(
                      ((inspection.rowCount - inspection.totalProblematicRows) /
                        Math.max(1, inspection.rowCount)) *
                        100
                    )
                  )}
                  %
                </span>
              </div>
            </div>
          </div>

          <ChartCanvas
            config={beforeAfterConfig}
            height={220}
            ariaLabel="Grouped bar chart comparing issue counts before and after cleaning"
          />
        </div>
      )}

      {/* Charts Row 1 */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-5 glass-panel rounded-xl p-6">
          <h2 className="font-display text-base font-semibold text-white">Issue Distribution</h2>
          <p className="text-xs text-slate-400 mt-0.5 mb-4">
            Breakdown across the 6 automated inspection classes ({issueCounts.total} total)
          </p>
          <ChartCanvas
            config={issueDistConfig}
            height={250}
            ariaLabel="Doughnut chart of detected data quality issues by category"
          />
        </div>

        <div className="lg:col-span-7 glass-panel rounded-xl p-6">
          <h2 className="font-display text-base font-semibold text-white">
            Column-Wise Quality Score
          </h2>
          <p className="text-xs text-slate-400 mt-0.5 mb-4">
            Health score per column (0–100) accounting for missingness, outliers, and validity
          </p>
          <ChartCanvas
            config={columnQualityConfig}
            height={Math.max(250, Math.min(420, columnProfiles.length * 28))}
            ariaLabel="Horizontal bar chart of column quality scores"
          />
        </div>
      </div>

      {/* Charts Row 2 */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-5 glass-panel rounded-xl p-6">
          <h2 className="font-display text-base font-semibold text-white">
            Reliability Dimension Profile
          </h2>
          <p className="text-xs text-slate-400 mt-0.5 mb-4">
            Multi-axis quality balance{baselineReliability ? ' vs. original baseline' : ''}
          </p>
          <ChartCanvas
            config={radarConfig}
            height={265}
            ariaLabel="Radar chart of the five data reliability dimensions"
          />
        </div>

        <div className="lg:col-span-7 glass-panel rounded-xl p-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="font-display text-base font-semibold text-white">
                Numeric Value Distribution &amp; Outlier Bins
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Rose bins indicate intervals falling outside Tukey 1.5x IQR fences
              </p>
            </div>
            {numericCols.length > 0 && (
              <select
                value={activeHistCol?.name ?? ''}
                onChange={(e) => setSelectedHistCol(e.target.value)}
                aria-label="Select numeric column for histogram"
                className="px-3 py-1.5 rounded-lg text-xs bg-[#040712] border border-white/[0.14] text-slate-200 focus:outline-none focus:border-blue-400"
              >
                {numericCols.map((c) => (
                  <option key={c.name} value={c.name}>
                    {c.name}
                  </option>
                ))}
              </select>
            )}
          </div>
          {activeHistCol ? (
            <>
              <ChartCanvas
                config={histogramConfig}
                height={225}
                ariaLabel={`Histogram for numeric column ${activeHistCol.name}`}
              />
              <div className="mt-3 pt-3 border-t border-white/[0.06] flex flex-wrap gap-5 text-xs text-slate-400 font-mono tabular-nums">
                <span>Min: {activeHistCol.stats.min}</span>
                <span>Median: {activeHistCol.stats.median}</span>
                <span>Mean: {activeHistCol.stats.mean}</span>
                <span>Max: {activeHistCol.stats.max}</span>
                <span>IQR: {activeHistCol.stats.iqr}</span>
              </div>
            </>
          ) : (
            <div className="h-[265px] flex items-center justify-center text-xs text-slate-400 border border-dashed border-white/[0.1] rounded-lg">
              No numeric columns with distribution bins detected in this dataset.
            </div>
          )}
        </div>
      </div>

      {/* Interactive Data Quality Heatmap */}
      <QualityHeatmap
        inspection={inspection}
        onInspectCategory={(cat, col) => onGoToRows(cat, col)}
      />

      {/* Custom Data Validation Rules */}
      <CustomRulesPanel
        columns={inspection.columns}
        rules={inspection.customRules ?? []}
        onAddRule={onAddCustomRule}
        onDeleteRule={onDeleteCustomRule}
        isUpdating={isUpdatingRules}
      />

      {/* Column-Wise Quality Table */}
      <div className="glass-panel rounded-xl overflow-hidden">
        <div className="p-5 border-b border-white/[0.08]">
          <h2 className="font-display text-base font-semibold text-white">
            Column-Wise Quality Breakdown
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Inferred semantic types, completeness, defect counts, and summary statistics
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-white/[0.08] text-slate-400 bg-white/[0.02]">
                <th className="py-3 px-5">Column</th>
                <th className="py-3 px-3">Inferred Type</th>
                <th className="py-3 px-3 text-right">Non-Null</th>
                <th className="py-3 px-3 text-right">Missing</th>
                <th className="py-3 px-3 text-right">Unique</th>
                <th className="py-3 px-3 text-right">Outliers</th>
                <th className="py-3 px-3 text-right">Invalid</th>
                <th className="py-3 px-3 text-right">Inconsistent</th>
                <th className="py-3 px-3 text-right">Suspicious</th>
                <th className="py-3 px-5 text-right">Score</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06] font-mono tabular-nums">
              {columnProfiles.map((col) => (
                <tr key={col.name} className="hover:bg-white/[0.03]">
                  <td className="py-3 px-5 font-sans font-medium text-white">
                    <div>{col.name}</div>
                    {col.notes.length > 0 && (
                      <div className="text-[11px] text-amber-400/90 font-normal mt-0.5">
                        {col.notes[0]}
                      </div>
                    )}
                  </td>
                  <td className="py-3 px-3 text-blue-300">{col.inferredType}</td>
                  <td className="py-3 px-3 text-right text-slate-300">
                    {col.nonNullCount}/{col.totalCount}
                  </td>
                  <td
                    className={`py-3 px-3 text-right ${
                      col.missingCount > 0 ? 'text-amber-400' : 'text-slate-400'
                    }`}
                  >
                    {col.missingCount} ({col.missingPct}%)
                  </td>
                  <td className="py-3 px-3 text-right text-slate-300">{col.uniqueCount}</td>
                  <td
                    className={`py-3 px-3 text-right ${
                      col.outlierCount > 0 ? 'text-amber-400' : 'text-slate-400'
                    }`}
                  >
                    {col.outlierCount}
                  </td>
                  <td
                    className={`py-3 px-3 text-right ${
                      col.invalidCount > 0 ? 'text-rose-400' : 'text-slate-400'
                    }`}
                  >
                    {col.invalidCount}
                  </td>
                  <td
                    className={`py-3 px-3 text-right ${
                      col.inconsistentCount > 0 ? 'text-cyan-400' : 'text-slate-400'
                    }`}
                  >
                    {col.inconsistentCount}
                  </td>
                  <td
                    className={`py-3 px-3 text-right ${
                      col.suspiciousCount > 0 ? 'text-fuchsia-400' : 'text-slate-400'
                    }`}
                  >
                    {col.suspiciousCount}
                  </td>
                  <td
                    className={`py-3 px-5 text-right font-semibold ${
                      col.qualityScore >= 85
                        ? 'text-emerald-400'
                        : col.qualityScore >= 65
                        ? 'text-blue-400'
                        : 'text-rose-400'
                    }`}
                  >
                    {col.qualityScore}/100
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
