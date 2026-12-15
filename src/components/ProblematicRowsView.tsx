import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  CopyCheck,
  Download,
  Edit3,
  History,
  RefreshCw,
  Save,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import type {
  CellIssue,
  DatasetInspection,
  DuplicateGroup,
  IssueCategory,
  IssueSeverity,
} from '../types/idri';
import {
  canSuggestMissingValue,
  getExpectedConstraintLabel,
  isMissingToken,
  validateCellValue,
} from '../utils/cellValidation';
import { downloadApiFile } from '../utils/download';

interface ProblematicRowsViewProps {
  inspection: DatasetInspection;
  initialCategory?: 'all' | IssueCategory;
  initialSearch?: string;
  onSaveCellCorrection: (params: {
    rowIndex: number;
    column: string;
    newValue: string;
    reason?: string;
  }) => Promise<boolean>;
  onResolveDuplicate: (params: {
    groupId?: string;
    keepRowIndex: number | null;
    removeRowIndices: number[];
  }) => Promise<boolean>;
  onReinspect: (id: string) => Promise<void>;
  isReinspecting: boolean;
  isMutating: boolean;
}

const CATEGORIES: Array<{ id: 'all' | IssueCategory; label: string }> = [
  { id: 'all', label: 'All Issues' },
  { id: 'missing', label: 'Missing' },
  { id: 'duplicate', label: 'Duplicate' },
  { id: 'outlier', label: 'Outlier' },
  { id: 'inconsistent', label: 'Inconsistent' },
  { id: 'invalid', label: 'Invalid' },
  { id: 'suspicious', label: 'Suspicious' },
];

const SEVERITY_TEXT: Record<IssueSeverity, string> = {
  critical: 'text-rose-400',
  high: 'text-amber-400',
  medium: 'text-blue-400',
  low: 'text-slate-400',
};

export function ProblematicRowsView({
  inspection,
  initialCategory = 'all',
  initialSearch = '',
  onSaveCellCorrection,
  onResolveDuplicate,
  onReinspect,
  isReinspecting,
  isMutating,
}: ProblematicRowsViewProps) {
  const [categoryFilter, setCategoryFilter] = useState<'all' | IssueCategory>(initialCategory);
  const [severityFilter, setSeverityFilter] = useState<'all' | IssueSeverity>('all');
  const [searchQuery, setSearchQuery] = useState(initialSearch);
  const [selectedRowIdx, setSelectedRowIdx] = useState<number | null>(
    inspection.problematicRows[0]?.rowIndex ?? null
  );

  // Inline cell editing state
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [editingIssue, setEditingIssue] = useState<CellIssue | null>(null);
  const [draftValue, setDraftValue] = useState('');

  // Duplicate review modal state
  const [reviewGroup, setReviewGroup] = useState<DuplicateGroup | null>(null);
  const [keepRowChoice, setKeepRowChoice] = useState<number | 'keep_both'>('keep_both');

  // Export button state
  const [downloadingCorrected, setDownloadingCorrected] = useState(false);
  const [localFeedback, setLocalFeedback] = useState<string | null>(null);

  useEffect(() => {
    setCategoryFilter(initialCategory);
    setSearchQuery(initialSearch);
  }, [initialCategory, initialSearch, inspection.id]);

  useEffect(() => {
    setEditingKey(null);
    setEditingIssue(null);
    setDraftValue('');
  }, [selectedRowIdx, inspection.id]);

  const colProfileMap = useMemo(
    () => new Map(inspection.columnProfiles.map((p) => [p.name, p])),
    [inspection.columnProfiles]
  );

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return inspection.problematicRows.filter((row) => {
      if (categoryFilter !== 'all' && !row.categories.includes(categoryFilter)) return false;
      if (severityFilter !== 'all' && row.highestSeverity !== severityFilter) return false;
      if (!q) return true;
      const rowText = Object.values(row.rowData).join(' ').toLowerCase();
      const reasonText = row.issues
        .map((i) => `${i.column} ${i.reason} ${i.algorithm ?? ''}`)
        .join(' ')
        .toLowerCase();
      return (
        String(row.rowIndex + 1).includes(q) ||
        rowText.includes(q) ||
        reasonText.includes(q)
      );
    });
  }, [inspection.problematicRows, categoryFilter, severityFilter, searchQuery]);

  const activeRow =
    filteredRows.find((r) => r.rowIndex === selectedRowIdx) ?? filteredRows[0] ?? null;

  // Track cells edited since last full inspection so the user sees immediate confirmation
  const pendingEditedCells = useMemo(() => {
    const set = new Set<string>();
    if (!inspection.hasPendingReinspection || !inspection.correctionHistory) return set;
    const inspTime = new Date(inspection.inspectedAt).getTime() || 0;
    for (const h of inspection.correctionHistory) {
      if (h.actionType === 'cell_edit' && new Date(h.timestamp).getTime() >= inspTime) {
        set.add(`${h.rowIndex}::${h.column}`);
      }
    }
    return set;
  }, [inspection.correctionHistory, inspection.hasPendingReinspection, inspection.inspectedAt]);

  const startEditingIssue = (iss: CellIssue, issueKey: string) => {
    setLocalFeedback(null);
    const currentCellVal = activeRow?.rowData[iss.column] ?? '';
    setEditingKey(issueKey);
    setEditingIssue(iss);
    setDraftValue(
      iss.category === 'missing' || isMissingToken(currentCellVal) ? '' : currentCellVal
    );
  };

  const cancelEditing = () => {
    setEditingKey(null);
    setEditingIssue(null);
    setDraftValue('');
  };

  const liveValidation = useMemo(() => {
    if (!editingIssue) return { valid: true };
    const profile = colProfileMap.get(editingIssue.column);
    const baseCheck = validateCellValue({
      column: editingIssue.column,
      value: draftValue,
      inferredType: profile?.inferredType ?? 'text',
      customRules: inspection.customRules ?? [],
      columnMedian: profile?.stats.median,
    });
    if (!baseCheck.valid) return baseCheck;

    const hasUniqueRule = (inspection.customRules ?? []).some(
      (r) => r.column === editingIssue.column && r.ruleType === 'unique'
    );
    if (hasUniqueRule) {
      const trimmed = draftValue.trim();
      const conflictIdx = inspection.previewRows.findIndex(
        (r, idx) => idx !== editingIssue.rowIndex && (r[editingIssue.column] ?? '').trim() === trimmed
      );
      if (conflictIdx !== -1) {
        return {
          valid: false,
          error: `Unique rule violation: "${trimmed}" already appears in row #${conflictIdx + 1}.`,
        };
      }
    }
    return { valid: true };
  }, [colProfileMap, draftValue, editingIssue, inspection.customRules, inspection.previewRows]);

  const handleConfirmSave = async () => {
    if (!editingIssue || !liveValidation.valid) return;
    const ok = await onSaveCellCorrection({
      rowIndex: editingIssue.rowIndex,
      column: editingIssue.column,
      newValue: draftValue,
      reason: `Manual ${editingIssue.category} correction in "${editingIssue.column}"`,
    });
    if (ok) {
      setLocalFeedback(
        `Saved correction for Row #${editingIssue.rowIndex + 1} (${editingIssue.column}). Click Re-run Inspection to update scores and issue list.`
      );
      cancelEditing();
    }
  };

  const openDuplicateReview = (iss: CellIssue) => {
    setLocalFeedback(null);
    let group =
      (iss.duplicateGroupId &&
        inspection.duplicateGroups?.find((g) => g.groupId === iss.duplicateGroupId)) ||
      inspection.duplicateGroups?.find((g) =>
        g.rows.some((r) => r.rowIndex === iss.rowIndex)
      ) ||
      null;

    if (!group && iss.originalRowIndex !== undefined) {
      const origFromProblematic = inspection.problematicRows.find(
        (pr) => pr.rowIndex === iss.originalRowIndex
      )?.rowData;
      const origFromPreview = inspection.previewRows[iss.originalRowIndex];
      const origData = origFromProblematic ?? origFromPreview;
      const dupData = activeRow?.rowData ?? inspection.previewRows[iss.rowIndex];
      if (origData && dupData) {
        const matchingColumns = inspection.columns.filter(
          (c) => (origData[c] ?? '').trim() === (dupData[c] ?? '').trim()
        );
        const differingColumns = inspection.columns.filter(
          (c) => !matchingColumns.includes(c)
        );
        group = {
          groupId: iss.duplicateGroupId ?? `dup_pair_${iss.originalRowIndex}_${iss.rowIndex}`,
          matchType: differingColumns.length === 0 ? 'exact' : 'key_conflict',
          matchReason: iss.reason,
          matchingColumns,
          differingColumns,
          rows: [
            { rowIndex: iss.originalRowIndex, rowData: origData },
            { rowIndex: iss.rowIndex, rowData: dupData },
          ],
        };
      }
    }

    if (group) {
      setReviewGroup(group);
      // Default to keeping the first occurrence for exact duplicates, or 'keep_both' when differing fields exist
      setKeepRowChoice(group.matchType === 'exact' ? group.rows[0].rowIndex : 'keep_both');
    }
  };

  const handleConfirmDuplicateResolution = async () => {
    if (!reviewGroup) return;
    if (keepRowChoice === 'keep_both') {
      setReviewGroup(null);
      setLocalFeedback('Kept both records intact. No rows were deleted.');
      return;
    }
    const removeRowIndices = reviewGroup.rows
      .map((r) => r.rowIndex)
      .filter((idx) => idx !== keepRowChoice);

    const ok = await onResolveDuplicate({
      groupId: reviewGroup.groupId,
      keepRowIndex: keepRowChoice,
      removeRowIndices,
    });
    if (ok) {
      setReviewGroup(null);
      setLocalFeedback(
        `Kept Row #${keepRowChoice + 1} and removed ${removeRowIndices.length} duplicate record(s). Click Re-run Inspection to recalculate scores.`
      );
    }
  };

  const handleDownloadCorrected = async () => {
    setDownloadingCorrected(true);
    try {
      const baseName = inspection.fileName.replace(/\.[^.]+$/, '');
      await downloadApiFile(
        `/api/inspections/${encodeURIComponent(inspection.id)}/export/csv?variant=cleaned`,
        `${baseName}_corrected.csv`
      );
    } finally {
      setDownloadingCorrected(false);
    }
  };

  const baselineScore = inspection.baselineReliability?.overallScore;
  const baselineIssues = inspection.baselineIssueCounts;
  const baselineRowCount = inspection.baselineRowCount ?? inspection.rowCount;
  const baselineFlaggedRows =
    inspection.baselineProblematicRowsCount ?? inspection.totalProblematicRows;
  const beforeCleanRate = Math.max(
    0,
    Math.round(((baselineRowCount - baselineFlaggedRows) / Math.max(1, baselineRowCount)) * 100)
  );
  const afterCleanRate = Math.max(
    0,
    Math.round(
      ((inspection.rowCount - inspection.totalProblematicRows) /
        Math.max(1, inspection.rowCount)) *
        100
    )
  );

  const correctionHistory = inspection.correctionHistory ?? [];

  return (
    <div className="space-y-6">
      {/* Header + Action Buttons */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-white">
            Explainable Anomaly &amp; Row Inspector
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Inspect and correct flagged records in{' '}
            <span className="text-slate-200">{inspection.fileName}</span> with cell-level
            validation, duplicate review, and audit history (
            {inspection.totalProblematicRows} flagged rows).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            disabled={isReinspecting || isMutating}
            onClick={() => void onReinspect(inspection.id)}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-all whitespace-nowrap cursor-pointer disabled:opacity-50 ${
              inspection.hasPendingReinspection
                ? 'bg-gradient-to-r from-amber-500 to-blue-600 text-white shadow-lg shadow-amber-500/20'
                : 'bg-gradient-to-r from-blue-600 to-violet-600 text-white hover:from-blue-500 hover:to-violet-500'
            }`}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isReinspecting ? 'animate-spin' : ''}`} />
            <span>{isReinspecting ? 'Re-inspecting…' : 'Re-run Inspection'}</span>
          </button>

          <button
            type="button"
            disabled={downloadingCorrected || isMutating}
            onClick={() => void handleDownloadCorrected()}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-medium text-slate-100 border border-white/15 bg-white/[0.04] hover:bg-white/[0.1] transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5 text-emerald-400" />
            <span>
              {downloadingCorrected ? 'Preparing CSV…' : 'Download Corrected Dataset'}
            </span>
          </button>
        </div>
      </div>

      {/* Pending Re-inspection / Save Feedback Banner */}
      {(inspection.hasPendingReinspection || localFeedback) && (
        <div
          className={`rounded-xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs ${
            inspection.hasPendingReinspection
              ? 'border-amber-500/35 bg-amber-500/10 text-amber-100'
              : 'border-emerald-500/35 bg-emerald-500/10 text-emerald-100'
          }`}
        >
          <div className="flex items-start gap-2.5">
            {inspection.hasPendingReinspection ? (
              <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
            )}
            <div>
              {localFeedback ??
                'Saved corrections are stored in the active working copy. Click Re-run Inspection to recalculate issue counts, charts, and reliability score.'}
            </div>
          </div>
          {inspection.hasPendingReinspection && (
            <button
              type="button"
              disabled={isReinspecting}
              onClick={() => void onReinspect(inspection.id)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-amber-500 text-slate-950 hover:bg-amber-400 transition-colors shrink-0 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isReinspecting ? 'animate-spin' : ''}`} />
              <span>Re-run Inspection Now</span>
            </button>
          )}
        </div>
      )}

      {/* Before Correction vs. After Correction Comparison */}
      {inspection.isCleaned && baselineScore !== undefined && baselineIssues && (
        <div className="glass-panel rounded-xl p-5 border border-emerald-500/25 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-semibold text-white">
                Before Correction vs. After Correction
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                {inspection.hasPendingReinspection
                  ? 'Pending Re-run Inspection — click Re-run Inspection to refresh After Correction metrics'
                  : 'Verified comparison between original uploaded dataset and corrected dataset'}
              </p>
            </div>
            <div className="text-xs font-mono text-emerald-400 tabular-nums">
              {correctionHistory.length} recorded correction
              {correctionHistory.length === 1 ? '' : 's'}
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs">
            <div className="p-3 rounded-lg bg-white/[0.02] border border-white/[0.07]">
              <div className="text-slate-400">Total Issues</div>
              <div className="mt-1 font-mono text-sm font-bold text-white tabular-nums">
                {baselineIssues.total} →{' '}
                <span className="text-blue-400">{inspection.issueCounts.total}</span>
              </div>
            </div>
            <div className="p-3 rounded-lg bg-white/[0.02] border border-white/[0.07]">
              <div className="text-slate-400">Missing Values</div>
              <div className="mt-1 font-mono text-sm font-bold text-white tabular-nums">
                {baselineIssues.missing} →{' '}
                <span className="text-blue-400">{inspection.issueCounts.missing}</span>
              </div>
            </div>
            <div className="p-3 rounded-lg bg-white/[0.02] border border-white/[0.07]">
              <div className="text-slate-400">Duplicates</div>
              <div className="mt-1 font-mono text-sm font-bold text-white tabular-nums">
                {baselineIssues.duplicate} →{' '}
                <span className="text-violet-400">{inspection.issueCounts.duplicate}</span>
              </div>
            </div>
            <div className="p-3 rounded-lg bg-white/[0.02] border border-white/[0.07]">
              <div className="text-slate-400">Invalid Values</div>
              <div className="mt-1 font-mono text-sm font-bold text-white tabular-nums">
                {baselineIssues.invalid} →{' '}
                <span className="text-rose-300">{inspection.issueCounts.invalid}</span>
              </div>
            </div>
            <div className="p-3 rounded-lg bg-white/[0.02] border border-white/[0.07]">
              <div className="text-slate-400">Reliability Score</div>
              <div className="mt-1 font-mono text-sm font-bold text-white tabular-nums">
                {baselineScore}% →{' '}
                <span className="text-emerald-400">
                  {inspection.reliability.overallScore}%
                </span>
              </div>
            </div>
            <div className="p-3 rounded-lg bg-white/[0.02] border border-white/[0.07]">
              <div className="text-slate-400">Clean Rate</div>
              <div className="mt-1 font-mono text-sm font-bold text-white tabular-nums">
                {beforeCleanRate}% →{' '}
                <span className="text-emerald-400">{afterCleanRate}%</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Filter Toolbar */}
      <div className="glass-panel rounded-xl p-4 flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1.5">
          {CATEGORIES.map((cat) => {
            const count =
              cat.id === 'all'
                ? inspection.totalProblematicRows
                : inspection.issueCounts[cat.id];
            const active = categoryFilter === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setCategoryFilter(cat.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
                  active
                    ? 'bg-blue-600 text-white'
                    : 'bg-white/[0.04] text-slate-300 hover:bg-white/[0.08]'
                }`}
              >
                {cat.label} ({count})
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <select
            value={severityFilter}
            onChange={(e) => setSeverityFilter(e.target.value as 'all' | IssueSeverity)}
            aria-label="Filter by severity"
            className="px-3 py-2 rounded-lg text-xs bg-[#040712] border border-white/[0.12] text-slate-200 focus:outline-none focus:border-blue-400"
          >
            <option value="all">All Severities</option>
            <option value="critical">Critical Only</option>
            <option value="high">High Only</option>
            <option value="medium">Medium Only</option>
            <option value="low">Low Only</option>
          </select>

          <div className="relative w-full sm:w-60">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search row, column, algorithm…"
              aria-label="Search problematic rows"
              className="w-full pl-9 pr-3 py-2 rounded-lg text-xs bg-[#040712] border border-white/[0.12] text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-blue-400"
            />
          </div>
        </div>
      </div>

      {filteredRows.length === 0 ? (
        <div className="glass-panel rounded-xl py-14 px-6 text-center">
          <CheckCircle2 className="w-10 h-10 text-emerald-400 mx-auto mb-3" />
          <h2 className="font-display text-lg font-semibold text-white">
            {inspection.totalProblematicRows === 0
              ? 'Zero problematic rows detected'
              : 'No rows match the selected filters'}
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            {inspection.totalProblematicRows === 0
              ? 'Every row in the active dataset passed all automated and custom inspection checks.'
              : 'Try broadening your category, severity, or search filter.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
          {/* Flagged rows grid */}
          <div className="xl:col-span-7 glass-panel rounded-xl overflow-hidden">
            <div className="overflow-x-auto max-h-[620px]">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="sticky top-0 z-10 bg-[#0b1224] border-b border-white/[0.1] text-slate-400">
                  <tr>
                    <th className="py-3 px-4 font-mono">Row #</th>
                    <th className="py-3 px-3">Severity</th>
                    <th className="py-3 px-3">Defects</th>
                    {inspection.columns.map((col) => (
                      <th key={col} className="py-3 px-3 whitespace-nowrap">
                        {col}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06] font-mono tabular-nums">
                  {filteredRows.slice(0, 150).map((row) => {
                    const isSelected = activeRow?.rowIndex === row.rowIndex;
                    const flaggedCols = new Map(row.issues.map((i) => [i.column, i]));
                    return (
                      <tr
                        key={row.rowIndex}
                        onClick={() => setSelectedRowIdx(row.rowIndex)}
                        className={`cursor-pointer transition-colors ${
                          isSelected ? 'bg-blue-500/15' : 'hover:bg-white/[0.04]'
                        }`}
                      >
                        <td className="py-2.5 px-4 text-slate-300 font-semibold">
                          #{row.rowIndex + 1}
                        </td>
                        <td
                          className={`py-2.5 px-3 font-sans font-semibold capitalize ${
                            SEVERITY_TEXT[row.highestSeverity]
                          }`}
                        >
                          {row.highestSeverity}
                        </td>
                        <td className="py-2.5 px-3 font-sans text-slate-300 whitespace-nowrap">
                          {row.issues.length} ({row.categories.join(', ')})
                        </td>
                        {inspection.columns.map((col) => {
                          const cellIss = flaggedCols.get(col);
                          const val = row.rowData[col] ?? '';
                          const isEmpty = isMissingToken(val);
                          const wasEdited = pendingEditedCells.has(`${row.rowIndex}::${col}`);
                          return (
                            <td
                              key={col}
                              title={
                                wasEdited
                                  ? `Edited to "${val}" (click Re-run Inspection to verify)`
                                  : cellIss
                                  ? `${cellIss.category.toUpperCase()}: ${cellIss.reason}`
                                  : val
                              }
                              className={`py-2.5 px-3 whitespace-nowrap max-w-[160px] truncate ${
                                wasEdited
                                  ? 'bg-emerald-500/15 text-emerald-200 font-semibold'
                                  : isEmpty
                                  ? 'bg-amber-500/15 text-amber-300 italic border-b border-amber-400/50'
                                  : cellIss
                                  ? 'bg-rose-500/15 text-rose-200 underline decoration-rose-400/60'
                                  : 'text-slate-300'
                              }`}
                            >
                              {val.trim() === '' ? '(empty)' : val}
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Explainable Row Diagnostics & Inline Cleaning Drawer */}
          <div className="xl:col-span-5 glass-panel rounded-xl p-5 flex flex-col gap-4">
            {activeRow && (
              <>
                <div className="border-b border-white/[0.08] pb-3">
                  <div className="text-xs text-slate-400">
                    Explainable Anomaly &amp; Cell Correction
                  </div>
                  <div className="mt-1 flex items-center justify-between">
                    <h2 className="font-display text-lg font-bold text-white tabular-nums">
                      Row #{activeRow.rowIndex + 1}
                    </h2>
                    <span
                      className={`text-xs font-semibold capitalize ${
                        SEVERITY_TEXT[activeRow.highestSeverity]
                      }`}
                    >
                      {activeRow.highestSeverity} severity · Anomaly index{' '}
                      {Math.round(activeRow.anomalyScore * 100)}%
                    </span>
                  </div>
                </div>

                <div>
                  <div className="text-xs font-medium text-slate-300 mb-2">
                    Cell-Level Explanations ({activeRow.issues.length})
                  </div>
                  <div className="space-y-3 max-h-[430px] overflow-y-auto pr-1">
                    {activeRow.issues.map((iss, idx) => {
                      const issueKey = `${iss.rowIndex}::${iss.column}::${iss.category}::${idx}`;
                      const isEditing = editingKey === issueKey;
                      const profile = colProfileMap.get(iss.column);
                      const inferredType = profile?.inferredType ?? 'text';
                      const expectedLabel =
                        iss.expected ||
                        getExpectedConstraintLabel(
                          iss.column,
                          inferredType,
                          inspection.customRules
                        );
                      const wasEdited = pendingEditedCells.has(
                        `${iss.rowIndex}::${iss.column}`
                      );
                      const missingSuggestion =
                        iss.category === 'missing'
                          ? canSuggestMissingValue(
                              iss.column,
                              inferredType,
                              profile?.stats.topValues ?? [],
                              profile?.nonNullCount ?? 0
                            )
                          : null;

                      const currentRowVal = activeRow.rowData[iss.column] ?? iss.value;

                      return (
                        <div
                          key={issueKey}
                          className={`p-3.5 rounded-lg border space-y-2 ${
                            wasEdited
                              ? 'bg-emerald-500/[0.06] border-emerald-500/30'
                              : 'bg-white/[0.03] border-white/[0.08]'
                          }`}
                        >
                          <div className="flex items-center justify-between text-xs gap-2">
                            <span className="font-mono font-semibold text-blue-300">
                              Column: {iss.column} (Row #{iss.rowIndex + 1})
                            </span>
                            <span
                              className={`capitalize font-medium shrink-0 ${
                                wasEdited
                                  ? 'text-emerald-400'
                                  : SEVERITY_TEXT[iss.severity]
                              }`}
                            >
                              {wasEdited
                                ? 'Saved (pending re-inspection)'
                                : `${iss.category} · ${iss.severity}`}
                            </span>
                          </div>

                          <p className="text-xs text-white leading-relaxed">{iss.reason}</p>

                          {iss.algorithm && (
                            <div className="text-[11px] text-slate-400">
                              <span className="text-slate-300 font-medium">Detector:</span>{' '}
                              {iss.algorithm}
                            </div>
                          )}

                          <div className="text-[11px] text-slate-400 font-mono">
                            Expected: <span className="text-slate-200">{expectedLabel}</span>
                          </div>

                          <div
                            className={`text-[11px] font-mono truncate ${
                              wasEdited ? 'text-emerald-300' : 'text-rose-300'
                            }`}
                          >
                            Current value:{' '}
                            {currentRowVal.trim() === '' ? '(empty)' : currentRowVal}
                          </div>

                          {missingSuggestion && (
                            <div className="text-[11px] text-slate-300 pt-1 border-t border-white/[0.05] space-y-1">
                              {missingSuggestion.value !== null ? (
                                <div className="flex items-center justify-between gap-2 text-emerald-300">
                                  <span>
                                    Suggested value:{' '}
                                    <span className="font-mono font-semibold">
                                      {missingSuggestion.value}
                                    </span>
                                  </span>
                                  {isEditing && (
                                    <button
                                      type="button"
                                      onClick={() => setDraftValue(missingSuggestion.value!)}
                                      className="px-2 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/30 text-[10px] font-medium hover:bg-emerald-500/30 cursor-pointer"
                                    >
                                      Use suggestion
                                    </button>
                                  )}
                                </div>
                              ) : (
                                <div className="text-amber-300/90 flex items-start gap-1.5">
                                  <Sparkles className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                                  <span>{missingSuggestion.note}</span>
                                </div>
                              )}
                            </div>
                          )}

                          {!missingSuggestion && iss.suggestedFix && (
                            <div className="text-[11px] text-emerald-300 pt-1 border-t border-white/[0.05]">
                              Recommended Fix: {iss.suggestedFix}
                            </div>
                          )}

                          {/* Action Bar */}
                          {!isEditing && (
                            <div className="pt-2 flex flex-wrap items-center gap-2">
                              {iss.category === 'duplicate' ? (
                                <button
                                  type="button"
                                  onClick={() => openDuplicateReview(iss)}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-violet-600/25 border border-violet-400/35 text-violet-200 hover:bg-violet-600/40 transition-colors cursor-pointer"
                                >
                                  <CopyCheck className="w-3.5 h-3.5" />
                                  <span>Review Duplicate</span>
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => startEditingIssue(iss, issueKey)}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-blue-600/25 border border-blue-400/35 text-blue-200 hover:bg-blue-600/40 transition-colors cursor-pointer"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                  <span>Edit Value</span>
                                </button>
                              )}
                            </div>
                          )}

                          {/* Inline Edit Form */}
                          {isEditing && (
                            <div className="mt-2 p-3 rounded-lg bg-[#040712] border border-blue-500/35 space-y-2.5">
                              <label
                                htmlFor={`edit-cell-${idx}`}
                                className="block text-[11px] font-medium text-slate-300"
                              >
                                Enter corrected value for{' '}
                                <span className="font-mono text-blue-300">{iss.column}</span>:
                              </label>
                              <input
                                id={`edit-cell-${idx}`}
                                type="text"
                                value={draftValue}
                                onChange={(e) => setDraftValue(e.target.value)}
                                placeholder={`Expected: ${expectedLabel}`}
                                className="w-full px-3 py-2 rounded-lg text-xs font-mono bg-[#0b1224] border border-white/[0.15] text-white placeholder:text-slate-500 focus:outline-none focus:border-blue-400"
                              />
                              <div
                                className={`text-[11px] ${
                                  liveValidation.valid ? 'text-emerald-400' : 'text-rose-400'
                                }`}
                              >
                                {liveValidation.valid
                                  ? 'Passes column validation rules.'
                                  : liveValidation.error}
                              </div>
                              <div className="flex items-center gap-2 pt-0.5">
                                <button
                                  type="button"
                                  disabled={!liveValidation.valid || isMutating}
                                  onClick={() => void handleConfirmSave()}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-500 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                                >
                                  <Save className="w-3.5 h-3.5" />
                                  <span>{isMutating ? 'Saving…' : 'Save Correction'}</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={isMutating}
                                  onClick={cancelEditing}
                                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium text-slate-300 border border-white/15 hover:bg-white/[0.08] transition-colors cursor-pointer"
                                >
                                  <X className="w-3.5 h-3.5" />
                                  <span>Cancel</span>
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="pt-2 border-t border-white/[0.08]">
                  <div className="text-xs font-medium text-slate-300 mb-2">
                    Full Record Values
                  </div>
                  <div className="max-h-40 overflow-y-auto space-y-1.5 text-xs font-mono">
                    {inspection.columns.map((col) => (
                      <div
                        key={col}
                        className="flex items-start justify-between gap-3 py-1 border-b border-white/[0.04]"
                      >
                        <span className="text-slate-400 shrink-0">{col}</span>
                        <span
                          className={`text-right break-all ${
                            isMissingToken(activeRow.rowData[col])
                              ? 'text-amber-300 italic'
                              : 'text-slate-200'
                          }`}
                        >
                          {activeRow.rowData[col]?.trim() === ''
                            ? '(empty)'
                            : activeRow.rowData[col]}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Correction History Log */}
      {correctionHistory.length > 0 && (
        <div className="glass-panel rounded-xl overflow-hidden">
          <div className="p-5 border-b border-white/[0.08] flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <History className="w-4 h-4 text-blue-400" />
              <div>
                <h2 className="font-display text-base font-semibold text-white">
                  Correction History
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Immutable audit log of verified cell edits and duplicate resolutions
                </p>
              </div>
            </div>
            <span className="text-xs font-mono text-slate-400 tabular-nums">
              {correctionHistory.length} change{correctionHistory.length === 1 ? '' : 's'}
            </span>
          </div>
          <div className="overflow-x-auto max-h-64">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="sticky top-0 bg-[#0b1224] border-b border-white/[0.08] text-slate-400">
                <tr>
                  <th className="py-3 px-4 font-mono">Row #</th>
                  <th className="py-3 px-4">Column</th>
                  <th className="py-3 px-4">Old Value</th>
                  <th className="py-3 px-4">New Value</th>
                  <th className="py-3 px-4">Reason</th>
                  <th className="py-3 px-4 text-right">Correction Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06] font-mono tabular-nums">
                {[...correctionHistory].reverse().map((entry) => (
                  <tr key={entry.id} className="hover:bg-white/[0.03]">
                    <td className="py-2.5 px-4 text-slate-300">#{entry.rowIndex + 1}</td>
                    <td className="py-2.5 px-4 text-blue-300">{entry.column}</td>
                    <td className="py-2.5 px-4 text-rose-300 max-w-[180px] truncate">
                      {entry.oldValue}
                    </td>
                    <td className="py-2.5 px-4 text-emerald-300 max-w-[180px] truncate">
                      {entry.newValue}
                    </td>
                    <td className="py-2.5 px-4 font-sans text-slate-300">{entry.reason}</td>
                    <td className="py-2.5 px-4 text-right text-slate-400 whitespace-nowrap">
                      {new Date(entry.timestamp).toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Active Dataset Preview (shows corrected values immediately) */}
      <div className="glass-panel rounded-xl overflow-hidden">
        <div className="p-5 border-b border-white/[0.08] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-semibold text-white">
              Active Dataset Preview
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Showing first {Math.min(25, inspection.previewRows.length)} rows of the active
              working copy (original uploaded file remains untouched)
            </p>
          </div>
          <span className="text-xs font-mono text-slate-400 tabular-nums">
            {inspection.rowCount.toLocaleString()} active rows
          </span>
        </div>
        <div className="overflow-x-auto max-h-72">
          <table className="w-full text-left border-collapse text-xs font-mono tabular-nums">
            <thead className="sticky top-0 bg-[#0b1224] border-b border-white/[0.1]">
              <tr>
                <th className="py-2.5 px-3 text-slate-500">Row #</th>
                {inspection.columns.map((col) => (
                  <th
                    key={col}
                    className="py-2.5 px-3 font-sans font-medium text-slate-200 whitespace-nowrap"
                  >
                    {col}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06]">
              {inspection.previewRows.slice(0, 25).map((row, rIdx) => (
                <tr key={rIdx} className="hover:bg-white/[0.03]">
                  <td className="py-2 px-3 text-slate-500">#{rIdx + 1}</td>
                  {inspection.columns.map((col) => {
                    const v = row[col] ?? '';
                    const empty = isMissingToken(v);
                    return (
                      <td
                        key={col}
                        className={`py-2 px-3 whitespace-nowrap max-w-[180px] truncate ${
                          empty ? 'text-amber-300 italic' : 'text-slate-300'
                        }`}
                      >
                        {v.trim() === '' ? '(empty)' : v}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Duplicate Review Modal */}
      {reviewGroup && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="dup-review-title"
        >
          <div className="glass-panel rounded-2xl border border-white/15 max-w-4xl w-full max-h-[90vh] flex flex-col overflow-hidden bg-[#070b18]">
            <div className="p-5 border-b border-white/[0.08] flex items-start justify-between gap-4">
              <div>
                <div className="text-xs font-medium text-violet-400">
                  {reviewGroup.matchType === 'exact'
                    ? 'Exact Duplicate Record Review'
                    : 'Key Conflict Review — Differing Values Detected'}
                </div>
                <h3 id="dup-review-title" className="font-display text-lg font-bold text-white mt-0.5">
                  Compare Duplicate Records
                </h3>
                <p className="text-xs text-slate-400 mt-1">{reviewGroup.matchReason}</p>
              </div>
              <button
                type="button"
                onClick={() => setReviewGroup(null)}
                aria-label="Close duplicate review"
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/[0.08] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-5">
              {reviewGroup.differingColumns.length > 0 && (
                <div className="rounded-lg border border-amber-500/35 bg-amber-500/10 p-3 text-xs text-amber-200 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  <div>
                    These rows share matching values in{' '}
                    <span className="font-mono font-semibold">
                      {reviewGroup.matchingColumns.join(', ')}
                    </span>
                    , but differ in{' '}
                    <span className="font-mono font-semibold">
                      {reviewGroup.differingColumns.join(', ')}
                    </span>
                    . Review carefully before removing any record.
                  </div>
                </div>
              )}

              {/* Side-by-side record comparison table */}
              <div className="overflow-x-auto border border-white/[0.08] rounded-xl">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="bg-[#0b1224] border-b border-white/[0.08] text-slate-400">
                    <tr>
                      <th className="py-2.5 px-4">Record</th>
                      <th className="py-2.5 px-3">Match Status</th>
                      {inspection.columns.map((col) => {
                        const differs = reviewGroup.differingColumns.includes(col);
                        return (
                          <th
                            key={col}
                            className={`py-2.5 px-3 whitespace-nowrap ${
                              differs ? 'text-amber-300' : 'text-slate-300'
                            }`}
                          >
                            {col} {differs ? '(Differs)' : ''}
                          </th>
                        );
                      })}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06] font-mono tabular-nums">
                    {reviewGroup.rows.map((r, idx) => (
                      <tr key={r.rowIndex} className="hover:bg-white/[0.03]">
                        <td className="py-2.5 px-4 font-semibold text-white whitespace-nowrap">
                          Row #{r.rowIndex + 1} {idx === 0 ? '(Original)' : '(Duplicate)'}
                        </td>
                        <td className="py-2.5 px-3 font-sans text-slate-300 whitespace-nowrap">
                          {reviewGroup.matchType === 'exact'
                            ? 'Identical row'
                            : `${reviewGroup.matchingColumns.length} matching cols`}
                        </td>
                        {inspection.columns.map((col) => {
                          const differs = reviewGroup.differingColumns.includes(col);
                          const val = r.rowData[col] ?? '';
                          return (
                            <td
                              key={col}
                              className={`py-2.5 px-3 whitespace-nowrap ${
                                differs
                                  ? 'bg-amber-500/15 text-amber-200 font-semibold'
                                  : 'text-slate-300'
                              }`}
                            >
                              {val.trim() === '' ? '(empty)' : val}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Explicit user selection */}
              <div className="space-y-2.5">
                <div className="text-xs font-semibold text-white">
                  Choose which record to keep:
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {reviewGroup.rows.map((r, idx) => (
                    <label
                      key={r.rowIndex}
                      className={`flex items-start gap-2.5 p-3 rounded-lg border cursor-pointer text-xs transition-colors ${
                        keepRowChoice === r.rowIndex
                          ? 'bg-blue-500/15 border-blue-400/50 text-white'
                          : 'bg-white/[0.02] border-white/[0.08] text-slate-300 hover:bg-white/[0.05]'
                      }`}
                    >
                      <input
                        type="radio"
                        name="keepDuplicateRecord"
                        checked={keepRowChoice === r.rowIndex}
                        onChange={() => setKeepRowChoice(r.rowIndex)}
                        className="mt-0.5 accent-blue-500"
                      />
                      <div>
                        <div className="font-semibold">
                          Keep Row #{r.rowIndex + 1}{' '}
                          {idx === 0 ? '(Original)' : `(Duplicate #${idx})`}
                        </div>
                        <div className="text-[11px] text-slate-400 mt-0.5">
                          Removes {reviewGroup.rows.length - 1} other record(s) in this group
                          after confirmation.
                        </div>
                      </div>
                    </label>
                  ))}

                  <label
                    className={`flex items-start gap-2.5 p-3 rounded-lg border cursor-pointer text-xs transition-colors sm:col-span-2 ${
                      keepRowChoice === 'keep_both'
                        ? 'bg-emerald-500/15 border-emerald-400/50 text-white'
                        : 'bg-white/[0.02] border-white/[0.08] text-slate-300 hover:bg-white/[0.05]'
                    }`}
                  >
                    <input
                      type="radio"
                      name="keepDuplicateRecord"
                      checked={keepRowChoice === 'keep_both'}
                      onChange={() => setKeepRowChoice('keep_both')}
                      className="mt-0.5 accent-emerald-500"
                    />
                    <div>
                      <div className="font-semibold">
                        Keep All Records (Do Not Delete)
                      </div>
                      <div className="text-[11px] text-slate-400 mt-0.5">
                        Preserves both records when differing fields represent valid distinct
                        entries.
                      </div>
                    </div>
                  </label>
                </div>
              </div>
            </div>

            <div className="p-4 border-t border-white/[0.08] flex items-center justify-end gap-3 bg-[#040712]/70">
              <button
                type="button"
                disabled={isMutating}
                onClick={() => setReviewGroup(null)}
                className="px-4 py-2 rounded-lg text-xs font-medium text-slate-300 border border-white/15 hover:bg-white/[0.08] transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isMutating}
                onClick={() => void handleConfirmDuplicateResolution()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold text-white bg-gradient-to-r from-blue-600 to-violet-600 hover:from-blue-500 hover:to-violet-500 transition-all cursor-pointer disabled:opacity-50"
              >
                <CopyCheck className="w-3.5 h-3.5" />
                <span>
                  {isMutating
                    ? 'Applying…'
                    : keepRowChoice === 'keep_both'
                    ? 'Keep Both Records'
                    : 'Confirm & Remove Duplicate'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
