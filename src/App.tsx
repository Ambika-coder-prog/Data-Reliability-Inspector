import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, ArrowLeft, ChevronRight, Download, UploadCloud } from 'lucide-react';
import type { SampleDatasetSpec } from '../server/engine/samples';
import { AnalyticsView } from './components/AnalyticsView';
import { DashboardView } from './components/DashboardView';
import { EmptyDatasetState } from './components/EmptyDatasetState';
import { ExportView } from './components/ExportView';
import { LandingPage } from './components/LandingPage';
import { ProblematicRowsView } from './components/ProblematicRowsView';
import {
  RecommendationsView,
  type RecommendationDecision,
} from './components/RecommendationsView';
import { Sidebar, type WorkspaceTab } from './components/Sidebar';
import { UploadView } from './components/UploadView';
import type {
  CleaningActionType,
  CleaningPreviewResult,
  DashboardSummary,
  DatasetInspection,
  IssueCategory,
  IssueSeverity,
  ValidationRuleType,
} from './types/idri';

const EMPTY_SUMMARY: DashboardSummary = {
  totalDatasets: 0,
  averageReliabilityScore: 0,
  totalIssuesDetected: 0,
  cleanedDatasetsCount: 0,
  history: [],
};

const TAB_TITLES: Record<WorkspaceTab, string> = {
  dashboard: 'Dashboard',
  upload: 'Upload Dataset',
  analytics: 'Analytics',
  rows: 'Problematic Rows',
  recommendations: 'Recommendations',
  export: 'Export Center',
};

const SESSION_STORAGE_KEY = 'idri_workspace_state_v1';

function readStoredSession(): {
  viewMode: 'landing' | 'workspace';
  activeTab: WorkspaceTab;
  activeInspectionId: string | null;
} {
  try {
    const raw = window.sessionStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return { viewMode: 'landing', activeTab: 'dashboard', activeInspectionId: null };
    const parsed = JSON.parse(raw) as {
      viewMode?: string;
      activeTab?: string;
      activeInspectionId?: string | null;
    };
    const validTabs: WorkspaceTab[] = [
      'dashboard',
      'upload',
      'analytics',
      'rows',
      'recommendations',
      'export',
    ];
    return {
      viewMode: parsed.viewMode === 'workspace' ? 'workspace' : 'landing',
      activeTab: validTabs.includes(parsed.activeTab as WorkspaceTab)
        ? (parsed.activeTab as WorkspaceTab)
        : 'dashboard',
      activeInspectionId:
        typeof parsed.activeInspectionId === 'string' ? parsed.activeInspectionId : null,
    };
  } catch {
    return { viewMode: 'landing', activeTab: 'dashboard', activeInspectionId: null };
  }
}

export default function App() {
  const [initialSession] = useState(readStoredSession);
  const [viewMode, setViewMode] = useState<'landing' | 'workspace'>(initialSession.viewMode);
  const [activeTab, setActiveTab] = useState<WorkspaceTab>(initialSession.activeTab);
  const [tabHistory, setTabHistory] = useState<WorkspaceTab[]>([]);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [summary, setSummary] = useState<DashboardSummary>(EMPTY_SUMMARY);
  const [samples, setSamples] = useState<SampleDatasetSpec[]>([]);
  const [activeInspection, setActiveInspection] = useState<DatasetInspection | null>(null);
  const [recDecisionsByInspection, setRecDecisionsByInspection] = useState<
    Record<string, Record<string, RecommendationDecision>>
  >({});
  const [recActionsByInspection, setRecActionsByInspection] = useState<
    Record<string, Record<string, CleaningActionType>>
  >({});

  const [isInspecting, setIsInspecting] = useState(false);
  const [isLoadingSample, setIsLoadingSample] = useState<string | null>(null);
  const [reinspectingId, setReinspectingId] = useState<string | null>(null);
  const [isCleaning, setIsCleaning] = useState(false);
  const [isMutatingCells, setIsMutatingCells] = useState(false);
  const [isPreviewing, setIsPreviewing] = useState(false);
  const [isUpdatingRules, setIsUpdatingRules] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [rowsInitialCategory, setRowsInitialCategory] = useState<'all' | IssueCategory>('all');
  const [rowsInitialSearch, setRowsInitialSearch] = useState('');

  const refreshSummary = useCallback(async () => {
    try {
      const res = await fetch('/api/inspections', { cache: 'no-store' });
      if (!res.ok) return;
      const data = (await res.json()) as DashboardSummary;
      setSummary(data);
    } catch {
      // Non-fatal background refresh error
    }
  }, []);

  const navigateToTab = useCallback(
    (
      nextTab: WorkspaceTab,
      options?: {
        preserveRowsFilter?: boolean;
        category?: 'all' | IssueCategory;
        search?: string;
      }
    ) => {
      setErrorMessage(null);
      if (nextTab === 'rows' && !options?.preserveRowsFilter) {
        setRowsInitialCategory(options?.category ?? 'all');
        setRowsInitialSearch(options?.search ?? '');
      }
      if (nextTab === 'dashboard') {
        void refreshSummary();
      }
      setActiveTab((prev) => {
        if (prev !== nextTab) {
          setTabHistory((hist) => [...hist.slice(-15), prev]);
        }
        return nextTab;
      });
    },
    [refreshSummary]
  );

  const handleGoBack = useCallback(() => {
    setErrorMessage(null);
    setTabHistory((hist) => {
      if (hist.length === 0) {
        setActiveTab('dashboard');
        void refreshSummary();
        return hist;
      }
      const prevTab = hist[hist.length - 1];
      setActiveTab(prevTab);
      if (prevTab === 'dashboard') void refreshSummary();
      return hist.slice(0, -1);
    });
  }, [refreshSummary]);

  useEffect(() => {
    try {
      window.sessionStorage.setItem(
        SESSION_STORAGE_KEY,
        JSON.stringify({
          viewMode,
          activeTab,
          activeInspectionId: activeInspection?.id ?? null,
        })
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [viewMode, activeTab, activeInspection?.id]);

  useEffect(() => {
    void refreshSummary();
    void (async () => {
      try {
        const res = await fetch('/api/samples');
        if (res.ok) {
          const data = (await res.json()) as { samples: SampleDatasetSpec[] };
          setSamples(data.samples);
        }
      } catch {
        // Ignore if unreachable during initial boot
      }
    })();

    if (initialSession.activeInspectionId) {
      void (async () => {
        try {
          const res = await fetch(
            `/api/inspections/${encodeURIComponent(initialSession.activeInspectionId!)}`,
            { cache: 'no-store' }
          );
          if (res.ok) {
            const restored = (await res.json()) as DatasetInspection;
            setActiveInspection(restored);
          }
        } catch {
          // Ignore restore failure if record was removed
        }
      })();
    }
  }, [initialSession.activeInspectionId, refreshSummary]);

  const handleOpenInspection = useCallback(
    async (id: string, targetTab?: WorkspaceTab) => {
      setErrorMessage(null);
      try {
        const res = await fetch(`/api/inspections/${encodeURIComponent(id)}`);
        if (!res.ok) {
          const err = (await res.json()) as { error?: string };
          throw new Error(err.error || 'Could not load inspection report.');
        }
        const data = (await res.json()) as DatasetInspection;
        setActiveInspection(data);
        setViewMode('workspace');
        const destination =
          targetTab ??
          (['analytics', 'rows', 'recommendations', 'export'].includes(activeTab)
            ? activeTab
            : 'analytics');
        navigateToTab(destination);
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : 'Failed to load inspection.');
      }
    },
    [activeTab, navigateToTab]
  );

  const uploadViaXhr = (
    url: string,
    payload: FormData | string,
    contentType?: string
  ): Promise<{ status: number; text: string }> =>
    new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', url, true);
      xhr.withCredentials = true;
      if (contentType) {
        xhr.setRequestHeader('Content-Type', contentType);
      }
      xhr.onload = () => resolve({ status: xhr.status, text: xhr.responseText ?? '' });
      xhr.onerror = () => reject(new Error('XMLHttpRequest transport failed.'));
      xhr.ontimeout = () => reject(new Error('Upload request timed out.'));
      xhr.timeout = 120000;
      xhr.send(payload);
    });

  const handleInspectFile = useCallback(
    async (file: File) => {
      setErrorMessage(null);
      setIsInspecting(true);
      try {
        const bytes = await file.arrayBuffer();
        const safeBlob = new Blob([bytes], {
          type: file.type || 'application/octet-stream',
        });
        const formData = new FormData();
        formData.append('file', safeBlob, file.name);

        let status = 0;
        let rawText = '';

        try {
          const res = await fetch('/api/inspect', {
            method: 'POST',
            body: formData,
            credentials: 'same-origin',
          });
          status = res.status;
          rawText = await res.text();
        } catch (fetchErr) {
          // Fallback 1: XMLHttpRequest multipart (bypasses any window.fetch iframe wrapper)
          const xhrFormData = new FormData();
          xhrFormData.append('file', safeBlob, file.name);
          try {
            const xhrRes = await uploadViaXhr('/api/inspect', xhrFormData);
            status = xhrRes.status;
            rawText = xhrRes.text;
          } catch {
            // Fallback 2: JSON base64 payload to /api/inspect-raw
            const uint8 = new Uint8Array(bytes);
            let binary = '';
            const chunkSize = 0x8000;
            for (let i = 0; i < uint8.length; i += chunkSize) {
              binary += String.fromCharCode(...uint8.subarray(i, i + chunkSize));
            }
            const jsonPayload = JSON.stringify({
              fileName: file.name,
              base64Content: btoa(binary),
            });
            try {
              const rawRes = await uploadViaXhr(
                '/api/inspect-raw',
                jsonPayload,
                'application/json'
              );
              status = rawRes.status;
              rawText = rawRes.text;
            } catch {
              const detail =
                fetchErr instanceof Error ? fetchErr.message : 'Network error';
              throw new Error(
                `Unable to reach the IDRI backend server (${detail}). Please confirm the dev server is running and reload the page.`
              );
            }
          }
        }

        let body: (DatasetInspection & { error?: string }) | null = null;
        try {
          body = JSON.parse(rawText) as DatasetInspection & { error?: string };
        } catch {
          body = null;
        }

        if (status < 200 || status >= 300 || !body) {
          throw new Error(
            body?.error ||
              `Inspection request failed (HTTP ${status || 'network'}). Please verify the dataset format and retry.`
          );
        }

        setActiveInspection(body);
        setViewMode('workspace');
        navigateToTab('analytics');
        await refreshSummary();
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : 'Failed to inspect uploaded file.');
      } finally {
        setIsInspecting(false);
      }
    },
    [navigateToTab, refreshSummary]
  );

  const handleRunSample = useCallback(
    async (sampleKey: SampleDatasetSpec['key']) => {
      setErrorMessage(null);
      setIsLoadingSample(sampleKey);
      try {
        const res = await fetch('/api/inspect-sample', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sampleKey }),
        });
        const body = (await res.json()) as DatasetInspection & { error?: string };
        if (!res.ok) {
          throw new Error(body.error || 'Failed to inspect sample dataset.');
        }
        setActiveInspection(body);
        setViewMode('workspace');
        navigateToTab('analytics');
        await refreshSummary();
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : 'Failed to run sample.');
      } finally {
        setIsLoadingSample(null);
      }
    },
    [navigateToTab, refreshSummary]
  );

  const handleApplyCleaning = useCallback(
    async (
      approvedActions: Array<{
        id: string;
        title: string;
        actionType: CleaningActionType;
        targetColumns: string[];
      }>
    ) => {
      if (!activeInspection) return;
      setErrorMessage(null);
      setIsCleaning(true);
      try {
        const res = await fetch(
          `/api/inspections/${encodeURIComponent(activeInspection.id)}/clean`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ approvedActions }),
          }
        );
        const body = (await res.json()) as DatasetInspection & { error?: string };
        if (!res.ok) {
          throw new Error(body.error || 'Cleaning operation failed.');
        }
        setRecDecisionsByInspection((prev) => {
          const copy = { ...prev };
          delete copy[body.id];
          return copy;
        });
        setRecActionsByInspection((prev) => {
          const copy = { ...prev };
          delete copy[body.id];
          return copy;
        });
        setActiveInspection(body);
        await refreshSummary();
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : 'Cleaning failed.');
      } finally {
        setIsCleaning(false);
      }
    },
    [activeInspection, refreshSummary]
  );

  const handleResetCleaning = useCallback(async () => {
    if (!activeInspection) return;
    setErrorMessage(null);
    setIsCleaning(true);
    try {
      const res = await fetch(
        `/api/inspections/${encodeURIComponent(activeInspection.id)}/reset-cleaning`,
        { method: 'POST' }
      );
      const body = (await res.json()) as DatasetInspection & { error?: string };
      if (!res.ok) throw new Error(body.error || 'Reset failed.');
      setRecDecisionsByInspection((prev) => {
        const copy = { ...prev };
        delete copy[body.id];
        return copy;
      });
      setRecActionsByInspection((prev) => {
        const copy = { ...prev };
        delete copy[body.id];
        return copy;
      });
      setActiveInspection(body);
      await refreshSummary();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Could not restore baseline.');
    } finally {
      setIsCleaning(false);
    }
  }, [activeInspection, refreshSummary]);

  const handlePreviewCleaning = useCallback(
    async (
      approvedActions: Array<{
        id: string;
        title: string;
        actionType: CleaningActionType;
        targetColumns: string[];
      }>
    ): Promise<CleaningPreviewResult | null> => {
      if (!activeInspection) return null;
      setErrorMessage(null);
      setIsPreviewing(true);
      try {
        const res = await fetch(
          `/api/inspections/${encodeURIComponent(activeInspection.id)}/preview-cleaning`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ approvedActions }),
          }
        );
        const body = (await res.json()) as CleaningPreviewResult & { error?: string };
        if (!res.ok) throw new Error(body.error || 'Preview simulation failed.');
        return body;
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : 'Preview simulation failed.');
        return null;
      } finally {
        setIsPreviewing(false);
      }
    },
    [activeInspection]
  );

  const handleAddCustomRule = useCallback(
    async (rule: {
      name: string;
      column: string;
      ruleType: ValidationRuleType;
      min?: number;
      max?: number;
      pattern?: string;
      allowedValues?: string[];
      severity: IssueSeverity;
    }) => {
      if (!activeInspection) return;
      setErrorMessage(null);
      setIsUpdatingRules(true);
      try {
        const res = await fetch(
          `/api/inspections/${encodeURIComponent(activeInspection.id)}/rules`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(rule),
          }
        );
        const body = (await res.json()) as DatasetInspection & { error?: string };
        if (!res.ok) throw new Error(body.error || 'Could not add validation rule.');
        setActiveInspection(body);
        await refreshSummary();
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : 'Could not add validation rule.');
      } finally {
        setIsUpdatingRules(false);
      }
    },
    [activeInspection, refreshSummary]
  );

  const handleDeleteCustomRule = useCallback(
    async (ruleId: string) => {
      if (!activeInspection) return;
      setErrorMessage(null);
      setIsUpdatingRules(true);
      try {
        const res = await fetch(
          `/api/inspections/${encodeURIComponent(activeInspection.id)}/rules/${encodeURIComponent(ruleId)}`,
          { method: 'DELETE' }
        );
        const body = (await res.json()) as DatasetInspection & { error?: string };
        if (!res.ok) throw new Error(body.error || 'Could not delete rule.');
        setActiveInspection(body);
        await refreshSummary();
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : 'Could not delete rule.');
      } finally {
        setIsUpdatingRules(false);
      }
    },
    [activeInspection, refreshSummary]
  );

  const handleReinspectInspection = useCallback(
    async (id: string) => {
      setErrorMessage(null);
      setReinspectingId(id);
      try {
        const res = await fetch(`/api/inspections/${encodeURIComponent(id)}/reinspect`, {
          method: 'POST',
        });
        const body = (await res.json()) as DatasetInspection & { error?: string };
        if (!res.ok) throw new Error(body.error || 'Re-inspection failed.');
        if (activeInspection?.id === id) {
          setActiveInspection(body);
        }
        await refreshSummary();
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : 'Re-inspection failed.');
      } finally {
        setReinspectingId(null);
      }
    },
    [activeInspection?.id, refreshSummary]
  );

  const handleSaveCellCorrection = useCallback(
    async (params: {
      rowIndex: number;
      column: string;
      newValue: string;
      reason?: string;
    }): Promise<boolean> => {
      if (!activeInspection) return false;
      setErrorMessage(null);
      setIsMutatingCells(true);
      try {
        const res = await fetch(
          `/api/inspections/${encodeURIComponent(activeInspection.id)}/correct-cell`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(params),
          }
        );
        const body = (await res.json()) as DatasetInspection & { error?: string };
        if (!res.ok) throw new Error(body.error || 'Could not save cell correction.');
        setActiveInspection(body);
        await refreshSummary();
        return true;
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : 'Could not save cell correction.');
        return false;
      } finally {
        setIsMutatingCells(false);
      }
    },
    [activeInspection, refreshSummary]
  );

  const handleResolveDuplicate = useCallback(
    async (params: {
      groupId?: string;
      keepRowIndex: number | null;
      removeRowIndices: number[];
    }): Promise<boolean> => {
      if (!activeInspection) return false;
      setErrorMessage(null);
      setIsMutatingCells(true);
      try {
        const res = await fetch(
          `/api/inspections/${encodeURIComponent(activeInspection.id)}/resolve-duplicate`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(params),
          }
        );
        const body = (await res.json()) as DatasetInspection & { error?: string };
        if (!res.ok) throw new Error(body.error || 'Could not resolve duplicate record.');
        setActiveInspection(body);
        await refreshSummary();
        return true;
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : 'Could not resolve duplicate record.');
        return false;
      } finally {
        setIsMutatingCells(false);
      }
    },
    [activeInspection, refreshSummary]
  );

  const handleOpenScoreAnalytics = useCallback(() => {
    if (activeInspection) {
      navigateToTab('analytics');
      return;
    }
    if (summary.history.length > 0) {
      void handleOpenInspection(summary.history[0].id, 'analytics');
      return;
    }
    navigateToTab('analytics');
  }, [activeInspection, handleOpenInspection, navigateToTab, summary.history]);

  const handleOpenDetectedIssues = useCallback(() => {
    if (activeInspection) {
      navigateToTab('rows');
      return;
    }
    const target =
      summary.history.find((item) => item.totalIssues > 0) ?? summary.history[0];
    if (target) {
      void handleOpenInspection(target.id, 'rows');
      return;
    }
    navigateToTab('rows');
  }, [activeInspection, handleOpenInspection, navigateToTab, summary.history]);

  const handleDeleteInspection = useCallback(
    async (id: string) => {
      setErrorMessage(null);
      try {
        const res = await fetch(`/api/inspections/${encodeURIComponent(id)}`, {
          method: 'DELETE',
        });
        if (!res.ok) return;
        if (activeInspection?.id === id) {
          setActiveInspection(null);
          if (['analytics', 'rows', 'recommendations', 'export'].includes(activeTab)) {
            setActiveTab('dashboard');
          }
        }
        await refreshSummary();
      } catch {
        setErrorMessage('Failed to delete inspection record.');
      }
    },
    [activeInspection?.id, activeTab, refreshSummary]
  );

  if (viewMode === 'landing') {
    return (
      <LandingPage
        onStartInspection={() => {
          setViewMode('workspace');
          setActiveTab('upload');
        }}
        onOpenDashboard={() => {
          setViewMode('workspace');
          setActiveTab('dashboard');
        }}
        onRunSample={(key) => void handleRunSample(key)}
        isLoadingSample={isLoadingSample !== null}
        totalInspections={summary.totalDatasets}
      />
    );
  }

  return (
    <div className="min-h-screen idri-backdrop text-slate-100 flex">
      <Sidebar
        activeTab={activeTab}
        onSelectTab={(tab) => navigateToTab(tab)}
        onGoHome={() => setViewMode('landing')}
        history={summary.history}
        activeInspectionId={activeInspection?.id ?? null}
        onSelectInspection={(id) => void handleOpenInspection(id)}
        mobileOpen={mobileMenuOpen}
        onSetMobileOpen={setMobileMenuOpen}
      />

      <div className="flex-1 flex flex-col min-w-0 pt-14 lg:pt-0">
        {/* Workspace Top Bar with Back Navigation, Breadcrumbs & Primary Action */}
        <header className="sticky top-0 z-20 hidden lg:flex items-center justify-between gap-8 px-8 py-4 border-b border-white/[0.08] bg-[#040712]/80 backdrop-blur-md">
          <div className="flex items-center gap-3 text-xs text-slate-400 min-w-0">
            {(activeTab !== 'dashboard' || tabHistory.length > 0) && (
              <button
                type="button"
                onClick={handleGoBack}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium text-slate-300 border border-white/10 hover:text-white hover:bg-white/[0.06] transition-colors cursor-pointer shrink-0"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back</span>
              </button>
            )}
            <div className="flex items-center gap-2 min-w-0">
              <button
                type="button"
                onClick={() => navigateToTab('dashboard')}
                className="hover:text-white transition-colors cursor-pointer whitespace-nowrap"
              >
                Workspace
              </button>
              <ChevronRight className="w-3.5 h-3.5 text-slate-600 shrink-0" />
              <span className="text-slate-200 font-medium whitespace-nowrap">
                {TAB_TITLES[activeTab]}
              </span>
              {activeInspection &&
                ['analytics', 'rows', 'recommendations', 'export'].includes(activeTab) && (
                  <>
                    <ChevronRight className="w-3.5 h-3.5 text-slate-600 shrink-0" />
                    <span className="font-mono text-blue-300 truncate max-w-[260px]">
                      {activeInspection.fileName}
                    </span>
                  </>
                )}
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {activeInspection && activeTab !== 'export' && (
              <button
                type="button"
                onClick={() => navigateToTab('export')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium text-slate-200 border border-white/15 hover:bg-white/[0.07] transition-colors whitespace-nowrap cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => navigateToTab('upload')}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold text-white bg-gradient-to-r from-blue-600 to-violet-600 hover:from-blue-500 hover:to-violet-500 transition-all whitespace-nowrap cursor-pointer"
            >
              <UploadCloud className="w-3.5 h-3.5" />
              <span>Upload Dataset</span>
            </button>
          </div>
        </header>

        <main className="flex-1 px-4 sm:px-8 py-6 max-w-[1320px] w-full mx-auto">
          {activeTab !== 'dashboard' && (
            <div className="lg:hidden mb-4 flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={handleGoBack}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-slate-200 border border-white/15 bg-white/[0.03] hover:bg-white/[0.08] cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back</span>
              </button>
              <span className="text-xs font-medium text-slate-400">{TAB_TITLES[activeTab]}</span>
            </div>
          )}

          {errorMessage && activeTab !== 'upload' && (
            <div className="mb-6 rounded-xl border border-rose-500/35 bg-rose-500/10 p-4 flex items-start gap-3 text-sm text-rose-200">
              <AlertCircle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
              <div>{errorMessage}</div>
            </div>
          )}

          {activeTab === 'dashboard' && (
            <DashboardView
              summary={summary}
              samples={samples}
              activeInspection={activeInspection}
              onNavigateTab={(tab) => navigateToTab(tab)}
              onGoToUpload={() => navigateToTab('upload')}
              onOpenInspection={(id, tab) => void handleOpenInspection(id, tab ?? 'analytics')}
              onOpenScoreAnalytics={handleOpenScoreAnalytics}
              onOpenDetectedIssues={handleOpenDetectedIssues}
              onReinspectInspection={(id) => void handleReinspectInspection(id)}
              onDeleteInspection={(id) => void handleDeleteInspection(id)}
              onRunSample={(key) => void handleRunSample(key)}
              isLoadingSample={isLoadingSample}
              reinspectingId={reinspectingId}
            />
          )}

          {activeTab === 'upload' && (
            <UploadView
              onInspectFile={handleInspectFile}
              onRunSample={handleRunSample}
              samples={samples}
              isInspecting={isInspecting}
              isLoadingSample={isLoadingSample}
              errorMessage={errorMessage}
            />
          )}

          {activeTab === 'analytics' &&
            (activeInspection ? (
              <AnalyticsView
                inspection={activeInspection}
                onGoToRows={(cat, col) => {
                  setRowsInitialCategory(cat ?? 'all');
                  setRowsInitialSearch(col ?? '');
                  navigateToTab('rows', { preserveRowsFilter: true });
                }}
                onGoToRecommendations={() => navigateToTab('recommendations')}
                onAddCustomRule={handleAddCustomRule}
                onDeleteCustomRule={handleDeleteCustomRule}
                isUpdatingRules={isUpdatingRules}
                onReinspect={(id) => handleReinspectInspection(id)}
                isReinspecting={reinspectingId === activeInspection.id}
              />
            ) : (
              <EmptyDatasetState
                tab="analytics"
                history={summary.history}
                onGoToUpload={() => navigateToTab('upload')}
                onGoToDashboard={() => navigateToTab('dashboard')}
                onGoBack={tabHistory.length > 0 ? handleGoBack : undefined}
                onSelectInspection={(id) => void handleOpenInspection(id, 'analytics')}
              />
            ))}

          {activeTab === 'rows' &&
            (activeInspection ? (
              <ProblematicRowsView
                inspection={activeInspection}
                initialCategory={rowsInitialCategory}
                initialSearch={rowsInitialSearch}
                onSaveCellCorrection={handleSaveCellCorrection}
                onResolveDuplicate={handleResolveDuplicate}
                onReinspect={(id) => handleReinspectInspection(id)}
                isReinspecting={reinspectingId === activeInspection.id}
                isMutating={isMutatingCells}
              />
            ) : (
              <EmptyDatasetState
                tab="rows"
                history={summary.history}
                onGoToUpload={() => navigateToTab('upload')}
                onGoToDashboard={() => navigateToTab('dashboard')}
                onGoBack={tabHistory.length > 0 ? handleGoBack : undefined}
                onSelectInspection={(id) => void handleOpenInspection(id, 'rows')}
              />
            ))}

          {activeTab === 'recommendations' &&
            (activeInspection ? (
              <RecommendationsView
                inspection={activeInspection}
                savedDecisions={recDecisionsByInspection[activeInspection.id]}
                savedActions={recActionsByInspection[activeInspection.id]}
                onDecisionsChange={(decisions, actions) => {
                  setRecDecisionsByInspection((prev) => ({
                    ...prev,
                    [activeInspection.id]: decisions,
                  }));
                  setRecActionsByInspection((prev) => ({
                    ...prev,
                    [activeInspection.id]: actions,
                  }));
                }}
                onPreviewCleaning={handlePreviewCleaning}
                onApplyCleaning={handleApplyCleaning}
                onResetCleaning={handleResetCleaning}
                onGoToExport={() => navigateToTab('export')}
                isCleaning={isCleaning}
                isPreviewing={isPreviewing}
              />
            ) : (
              <EmptyDatasetState
                tab="recommendations"
                history={summary.history}
                onGoToUpload={() => navigateToTab('upload')}
                onGoToDashboard={() => navigateToTab('dashboard')}
                onGoBack={tabHistory.length > 0 ? handleGoBack : undefined}
                onSelectInspection={(id) => void handleOpenInspection(id, 'recommendations')}
              />
            ))}

          {activeTab === 'export' &&
            (activeInspection ? (
              <ExportView inspection={activeInspection} />
            ) : (
              <EmptyDatasetState
                tab="export"
                history={summary.history}
                onGoToUpload={() => navigateToTab('upload')}
                onGoToDashboard={() => navigateToTab('dashboard')}
                onGoBack={tabHistory.length > 0 ? handleGoBack : undefined}
                onSelectInspection={(id) => void handleOpenInspection(id, 'export')}
              />
            ))}
        </main>
      </div>
    </div>
  );
}
