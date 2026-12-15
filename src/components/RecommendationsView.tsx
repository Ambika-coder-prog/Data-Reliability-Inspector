import { useEffect, useState } from 'react';
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Eye,
  RotateCcw,
  Sparkles,
  X,
} from 'lucide-react';
import type {
  CleaningActionType,
  CleaningPreviewResult,
  DatasetInspection,
} from '../types/idri';

export type RecommendationDecision = 'approved' | 'rejected';

interface RecommendationsViewProps {
  inspection: DatasetInspection;
  savedDecisions?: Record<string, RecommendationDecision>;
  savedActions?: Record<string, CleaningActionType>;
  onDecisionsChange?: (
    decisions: Record<string, RecommendationDecision>,
    actions: Record<string, CleaningActionType>
  ) => void;
  onPreviewCleaning: (
    approvedActions: Array<{
      id: string;
      title: string;
      actionType: CleaningActionType;
      targetColumns: string[];
    }>
  ) => Promise<CleaningPreviewResult | null>;
  onApplyCleaning: (
    approvedActions: Array<{
      id: string;
      title: string;
      actionType: CleaningActionType;
      targetColumns: string[];
    }>
  ) => Promise<void>;
  onResetCleaning: () => Promise<void>;
  onGoToExport: () => void;
  isCleaning: boolean;
  isPreviewing: boolean;
}

export function RecommendationsView({
  inspection,
  savedDecisions,
  savedActions,
  onDecisionsChange,
  onPreviewCleaning,
  onApplyCleaning,
  onResetCleaning,
  onGoToExport,
  isCleaning,
  isPreviewing,
}: RecommendationsViewProps) {
  const [decisions, setDecisions] = useState<Record<string, RecommendationDecision>>({});
  const [selectedActions, setSelectedActions] = useState<Record<string, CleaningActionType>>({});
  const [previewResult, setPreviewResult] = useState<CleaningPreviewResult | null>(null);

  useEffect(() => {
    const nextDecisions: Record<string, RecommendationDecision> = {};
    const nextActions: Record<string, CleaningActionType> = {};
    for (const rec of inspection.recommendations) {
      nextDecisions[rec.id] =
        savedDecisions?.[rec.id] ?? (rec.approved ? 'approved' : 'rejected');
      nextActions[rec.id] = savedActions?.[rec.id] ?? rec.actionType;
    }
    setDecisions(nextDecisions);
    setSelectedActions(nextActions);
    setPreviewResult(null);
  }, [inspection.id, inspection.recommendations, savedDecisions, savedActions]);

  const approvedCount = inspection.recommendations.filter(
    (r) => decisions[r.id] === 'approved'
  ).length;
  const rejectedCount = inspection.recommendations.filter(
    (r) => decisions[r.id] === 'rejected'
  ).length;

  const buildPayload = () =>
    inspection.recommendations
      .filter((r) => decisions[r.id] === 'approved')
      .map((r) => ({
        id: r.id,
        title: r.title,
        actionType: selectedActions[r.id] ?? r.actionType,
        targetColumns: r.targetColumns,
      }));

  const updateDecisionState = (
    nextDecisions: Record<string, RecommendationDecision>,
    nextActions: Record<string, CleaningActionType> = selectedActions
  ) => {
    setDecisions(nextDecisions);
    setSelectedActions(nextActions);
    setPreviewResult(null);
    onDecisionsChange?.(nextDecisions, nextActions);
  };

  const handleToggleAll = (decision: RecommendationDecision) => {
    const updated: Record<string, RecommendationDecision> = {};
    for (const r of inspection.recommendations) {
      updated[r.id] = decision;
    }
    updateDecisionState(updated);
  };

  const handlePreview = async () => {
    const payload = buildPayload();
    if (payload.length === 0) return;
    const res = await onPreviewCleaning(payload);
    if (res) setPreviewResult(res);
  };

  const handleApply = () => {
    const payload = buildPayload();
    if (payload.length === 0) return;
    setPreviewResult(null);
    void onApplyCleaning(payload);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-white">
            Smart Cleaning Recommendations
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Review detailed issue explanations, preview cell-level changes in a dry run, and
            approve fixes for <span className="text-slate-200">{inspection.fileName}</span>.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          {inspection.isCleaned && (
            <button
              type="button"
              disabled={isCleaning}
              onClick={() => void onResetCleaning()}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-medium text-slate-200 border border-white/15 hover:bg-white/[0.07] transition-colors cursor-pointer disabled:opacity-50"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Restore Raw Baseline</span>
            </button>
          )}
          <button
            type="button"
            onClick={onGoToExport}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-medium text-blue-300 border border-blue-400/30 bg-blue-500/10 hover:bg-blue-500/20 transition-colors cursor-pointer"
          >
            <span>Go to Export Center</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Before -> After Summary Banner when cleaned */}
      {inspection.isCleaned && inspection.baselineReliability && (
        <div className="glass-panel rounded-xl p-5 border border-emerald-500/30 bg-emerald-500/[0.06] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
            <div>
              <div className="text-sm font-semibold text-white">
                Approved cleaning operations applied to working copy
              </div>
              <div className="text-xs text-slate-300 mt-1 tabular-nums">
                Reliability Score improved from{' '}
                <span className="font-mono font-semibold text-slate-200">
                  {inspection.baselineReliability.overallScore}/100
                </span>{' '}
                to{' '}
                <span className="font-mono font-semibold text-emerald-400">
                  {inspection.reliability.overallScore}/100
                </span>{' '}
                · Issues reduced from{' '}
                <span className="font-mono">{inspection.baselineIssueCounts?.total ?? 0}</span> to{' '}
                <span className="font-mono">{inspection.issueCounts.total}</span> · Original file
                preserved unchanged.
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Dry-Run Preview Panel */}
      {previewResult && (
        <div className="glass-panel rounded-xl overflow-hidden border border-blue-400/40">
          <div className="p-5 border-b border-white/[0.08] flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-blue-500/[0.07]">
            <div>
              <div className="text-xs font-medium text-blue-300">Dry-Run Simulation (No Data Modified Yet)</div>
              <h2 className="font-display text-lg font-bold text-white mt-0.5">
                Projected Cleaning Impact Preview
              </h2>
            </div>
            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => setPreviewResult(null)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs text-slate-300 border border-white/15 hover:bg-white/[0.07] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                <span>Close Preview</span>
              </button>
              <button
                type="button"
                disabled={isCleaning}
                onClick={handleApply}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold text-white bg-gradient-to-r from-blue-600 to-violet-600 hover:from-blue-500 hover:to-violet-500 transition-all cursor-pointer disabled:opacity-50"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>{isCleaning ? 'Applying…' : 'Confirm & Apply Cleaning'}</span>
              </button>
            </div>
          </div>

          <div className="p-5 grid grid-cols-2 lg:grid-cols-5 gap-3 text-xs border-b border-white/[0.08]">
            <div className="p-3 rounded-lg bg-white/[0.02] border border-white/[0.07]">
              <div className="text-slate-400">Projected Score</div>
              <div className="mt-1 font-mono text-base font-bold text-white tabular-nums">
                {previewResult.beforeReliability.overallScore} →{' '}
                <span className="text-emerald-400">
                  {previewResult.afterReliability.overallScore}
                </span>
              </div>
            </div>
            <div className="p-3 rounded-lg bg-white/[0.02] border border-white/[0.07]">
              <div className="text-slate-400">Issues Remaining</div>
              <div className="mt-1 font-mono text-base font-bold text-white tabular-nums">
                {previewResult.beforeIssueCounts.total} →{' '}
                <span className="text-blue-400">{previewResult.afterIssueCounts.total}</span>
              </div>
            </div>
            <div className="p-3 rounded-lg bg-white/[0.02] border border-white/[0.07]">
              <div className="text-slate-400">Row Count</div>
              <div className="mt-1 font-mono text-base font-bold text-white tabular-nums">
                {previewResult.beforeRowCount} → {previewResult.afterRowCount}
              </div>
            </div>
            <div className="p-3 rounded-lg bg-white/[0.02] border border-white/[0.07]">
              <div className="text-slate-400">Cells Modified</div>
              <div className="mt-1 font-mono text-base font-bold text-amber-300 tabular-nums">
                {previewResult.totalCellsModified}
              </div>
            </div>
            <div className="p-3 rounded-lg bg-white/[0.02] border border-white/[0.07]">
              <div className="text-slate-400">Rows Removed</div>
              <div className="mt-1 font-mono text-base font-bold text-rose-300 tabular-nums">
                {previewResult.totalRowsRemoved}
              </div>
            </div>
          </div>

          <div className="overflow-x-auto max-h-72">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="sticky top-0 bg-[#0b1224] border-b border-white/[0.1] text-slate-400">
                <tr>
                  <th className="py-2.5 px-4 font-mono">Row #</th>
                  <th className="py-2.5 px-3">Column</th>
                  <th className="py-2.5 px-3">Change Type</th>
                  <th className="py-2.5 px-3">Before</th>
                  <th className="py-2.5 px-3">After</th>
                  <th className="py-2.5 px-4">Operation</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06] font-mono tabular-nums">
                {previewResult.diffs.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-6 text-center text-slate-400 font-sans">
                      Selected operations produce no cell or row modifications on the active data.
                    </td>
                  </tr>
                ) : (
                  previewResult.diffs.slice(0, 80).map((d, idx) => (
                    <tr key={idx} className="hover:bg-white/[0.03]">
                      <td className="py-2 px-4 text-slate-400">
                        {d.changeType === 'removed_column' ? '—' : `#${d.rowIndex + 1}`}
                      </td>
                      <td className="py-2 px-3 text-blue-300">{d.column}</td>
                      <td className="py-2 px-3 font-sans text-slate-300 capitalize">
                        {d.changeType.replace('_', ' ')}
                      </td>
                      <td className="py-2 px-3 text-rose-300 max-w-[180px] truncate">
                        {d.beforeValue}
                      </td>
                      <td className="py-2 px-3 text-emerald-300 max-w-[180px] truncate">
                        {d.afterValue}
                      </td>
                      <td className="py-2 px-4 font-sans text-slate-400 truncate max-w-[240px]">
                        {d.operationTitle}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {inspection.recommendations.length === 0 ? (
        <div className="glass-panel rounded-xl py-14 px-6 text-center">
          <CheckCircle2 className="w-10 h-10 text-emerald-400 mx-auto mb-3" />
          <h2 className="font-display text-lg font-semibold text-white">
            No cleaning operations needed
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            Your dataset currently has {inspection.issueCounts.total} unresolved structural issues
            and a {inspection.reliability.overallScore}/100 reliability score.
          </p>
        </div>
      ) : (
        <>
          {/* Approval Action Bar */}
          <div className="glass-panel rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-300">
              <span className="tabular-nums font-medium">
                {approvedCount} approved · {rejectedCount} rejected
              </span>
              <span className="text-slate-600" aria-hidden="true">
                ·
              </span>
              <button
                type="button"
                onClick={() => handleToggleAll('approved')}
                className="text-blue-400 hover:text-blue-300 cursor-pointer"
              >
                Approve All
              </button>
              <button
                type="button"
                onClick={() => handleToggleAll('rejected')}
                className="text-slate-400 hover:text-rose-300 cursor-pointer"
              >
                Reject All
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={approvedCount === 0 || isPreviewing || isCleaning}
                onClick={() => void handlePreview()}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-xs font-semibold text-blue-200 border border-blue-400/35 bg-blue-500/10 hover:bg-blue-500/20 transition-colors cursor-pointer disabled:opacity-50"
              >
                <Eye className="w-3.5 h-3.5" />
                <span>{isPreviewing ? 'Simulating…' : 'Preview Changes'}</span>
              </button>

              <button
                type="button"
                disabled={approvedCount === 0 || isCleaning || isPreviewing}
                onClick={handleApply}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg text-xs font-semibold text-white bg-gradient-to-r from-blue-600 to-violet-600 hover:from-blue-500 hover:to-violet-500 transition-all cursor-pointer disabled:opacity-50"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>
                  {isCleaning
                    ? 'Applying Cleaning…'
                    : `Apply ${approvedCount} Approved Operation${approvedCount === 1 ? '' : 's'}`}
                </span>
              </button>
            </div>
          </div>

          {/* Recommendation List */}
          <div className="space-y-3">
            {inspection.recommendations.map((rec) => {
              const decision = decisions[rec.id] ?? 'approved';
              const isApproved = decision === 'approved';
              const isRejected = decision === 'rejected';
              const chosenAction = selectedActions[rec.id] ?? rec.actionType;
              const sevColor =
                rec.severity === 'critical'
                  ? 'text-rose-400'
                  : rec.severity === 'high'
                  ? 'text-amber-400'
                  : rec.severity === 'medium'
                  ? 'text-blue-400'
                  : 'text-slate-400';

              return (
                <div
                  key={rec.id}
                  className={`glass-panel rounded-xl p-5 transition-colors ${
                    isApproved
                      ? 'border-blue-400/35'
                      : isRejected
                      ? 'border-rose-500/20 opacity-85'
                      : 'border-white/[0.08]'
                  }`}
                >
                  <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                    <div className="flex-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs mb-1.5">
                        <span className={`font-semibold capitalize ${sevColor}`}>
                          {rec.severity} priority
                        </span>
                        <span className="text-slate-600" aria-hidden="true">
                          ·
                        </span>
                        <span className="text-slate-400 capitalize">{rec.category}</span>
                        <span className="text-slate-600" aria-hidden="true">
                          ·
                        </span>
                        <span className="font-mono text-slate-300 tabular-nums">
                          {rec.affectedRowCount} row{rec.affectedRowCount === 1 ? '' : 's'} affected
                        </span>
                        <span className="text-slate-600" aria-hidden="true">
                          ·
                        </span>
                        <span className="text-emerald-400 font-mono tabular-nums">
                          Est. +{rec.estimatedScoreGain} pts
                        </span>
                      </div>

                      <h3 className="font-display text-base font-semibold text-white">
                        {rec.title}
                      </h3>
                      <p className="mt-1 text-xs text-slate-300 leading-relaxed">
                        {rec.description}
                      </p>
                      {rec.detailedExplanation && (
                        <p className="mt-1 text-xs text-slate-400 leading-relaxed">
                          {rec.detailedExplanation}
                        </p>
                      )}
                      {rec.exampleValues && rec.exampleValues.length > 0 && (
                        <div className="mt-2 text-[11px] font-mono text-slate-400">
                          Examples: {rec.exampleValues.join(' · ')}
                        </div>
                      )}
                      <p className="mt-1.5 text-xs text-slate-400">
                        <strong className="text-slate-300 font-medium">Recommended Outcome:</strong>{' '}
                        {rec.impact}
                      </p>
                    </div>

                    <div className="flex flex-col sm:flex-row lg:flex-col items-stretch sm:items-center lg:items-end gap-2.5 shrink-0">
                      <select
                        value={chosenAction}
                        onChange={(e) => {
                          const nextActions = {
                            ...selectedActions,
                            [rec.id]: e.target.value as CleaningActionType,
                          };
                          updateDecisionState(decisions, nextActions);
                        }}
                        aria-label={`Correction strategy for ${rec.title}`}
                        className="px-3 py-2 rounded-lg text-xs bg-[#040712] border border-white/[0.14] text-slate-200 focus:outline-none focus:border-blue-400"
                      >
                        {rec.availableActions.map((act) => (
                          <option key={act.type} value={act.type}>
                            {act.label}
                          </option>
                        ))}
                      </select>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            updateDecisionState({ ...decisions, [rec.id]: 'approved' })
                          }
                          className={`inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                            isApproved
                              ? 'bg-blue-600/25 text-blue-200 border border-blue-400/40'
                              : 'bg-white/[0.04] text-slate-400 border border-white/[0.1] hover:text-white'
                          }`}
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>{isApproved ? 'Approved' : 'Approve'}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            updateDecisionState({ ...decisions, [rec.id]: 'rejected' })
                          }
                          className={`inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                            isRejected
                              ? 'bg-rose-500/20 text-rose-200 border border-rose-400/40'
                              : 'bg-white/[0.04] text-slate-400 border border-white/[0.1] hover:text-rose-200'
                          }`}
                        >
                          <X className="w-3.5 h-3.5" />
                          <span>{isRejected ? 'Rejected' : 'Reject'}</span>
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
