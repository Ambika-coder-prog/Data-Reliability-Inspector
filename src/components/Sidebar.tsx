import {
  AlertTriangle,
  BarChart3,
  Download,
  Home,
  LayoutDashboard,
  Menu,
  Sparkles,
  UploadCloud,
  X,
} from 'lucide-react';
import type { InspectionListItem } from '../types/idri';

export type WorkspaceTab =
  | 'dashboard'
  | 'upload'
  | 'analytics'
  | 'rows'
  | 'recommendations'
  | 'export';

interface SidebarProps {
  activeTab: WorkspaceTab;
  onSelectTab: (tab: WorkspaceTab) => void;
  onGoHome: () => void;
  history: InspectionListItem[];
  activeInspectionId: string | null;
  onSelectInspection: (id: string) => void;
  mobileOpen: boolean;
  onSetMobileOpen: (open: boolean) => void;
}

export function Sidebar({
  activeTab,
  onSelectTab,
  onGoHome,
  history,
  activeInspectionId,
  onSelectInspection,
  mobileOpen,
  onSetMobileOpen,
}: SidebarProps) {
  const hasActive = Boolean(activeInspectionId);

  const navItems: Array<{
    id: WorkspaceTab;
    label: string;
    icon: typeof LayoutDashboard;
    requiresDataset?: boolean;
  }> = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'upload', label: 'Upload Dataset', icon: UploadCloud },
    { id: 'analytics', label: 'Analytics', icon: BarChart3, requiresDataset: true },
    { id: 'rows', label: 'Problematic Rows', icon: AlertTriangle, requiresDataset: true },
    { id: 'recommendations', label: 'Recommendations', icon: Sparkles, requiresDataset: true },
    { id: 'export', label: 'Export Center', icon: Download, requiresDataset: true },
  ];

  const sidebarBody = (
    <div className="flex flex-col h-full bg-[#060b19]/95 border-r border-white/[0.08] w-64">
      <div className="px-5 py-5 border-b border-white/[0.08] flex items-center justify-between">
        <button
          type="button"
          onClick={onGoHome}
          className="text-left group cursor-pointer focus-visible:outline-2 focus-visible:outline-blue-400 rounded"
        >
          <div className="font-display text-lg font-bold tracking-tight text-white group-hover:text-blue-400 transition-colors">
            IDRI
          </div>
          <div className="text-[11px] text-slate-400 truncate max-w-[175px]">
            Data Reliability Inspector
          </div>
        </button>
        <button
          type="button"
          onClick={() => onSetMobileOpen(false)}
          className="lg:hidden p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/[0.06] cursor-pointer"
          aria-label="Close navigation menu"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto" aria-label="Workspace navigation">
        <div className="px-3 pb-2 text-[11px] font-medium text-slate-500">Workspace</div>
        {navItems.map((item) => {
          const Icon = item.icon;
          const awaitingDataset = item.requiresDataset && !hasActive;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              aria-current={isActive ? 'page' : undefined}
              onClick={() => {
                onSelectTab(item.id);
                onSetMobileOpen(false);
              }}
              className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                isActive
                  ? 'bg-gradient-to-r from-blue-600/25 to-violet-600/20 text-white border border-blue-400/30'
                  : awaitingDataset
                  ? 'text-slate-400 hover:text-white hover:bg-white/[0.05] border border-transparent'
                  : 'text-slate-300 hover:text-white hover:bg-white/[0.05] border border-transparent'
              }`}
            >
              <span className="flex items-center gap-3 min-w-0">
                <Icon
                  className={`w-4 h-4 shrink-0 ${
                    isActive
                      ? 'text-blue-400'
                      : awaitingDataset
                      ? 'text-slate-500'
                      : 'text-slate-400'
                  }`}
                />
                <span className="truncate">{item.label}</span>
              </span>
              {awaitingDataset && (
                <span className="w-1.5 h-1.5 rounded-full bg-slate-600 shrink-0" aria-hidden="true" />
              )}
            </button>
          );
        })}

        {history.length > 0 && (
          <div className="pt-6">
            <div className="px-3 pb-2 text-[11px] font-medium text-slate-500">
              Recent Datasets
            </div>
            <div className="space-y-1">
              {history.slice(0, 6).map((ds) => {
                const selected = ds.id === activeInspectionId;
                return (
                  <button
                    key={ds.id}
                    type="button"
                    onClick={() => {
                      onSelectInspection(ds.id);
                      onSetMobileOpen(false);
                    }}
                    className={`w-full text-left px-3 py-2 rounded-lg text-xs transition-colors cursor-pointer ${
                      selected
                        ? 'bg-white/[0.08] text-white border border-white/[0.12]'
                        : 'text-slate-400 hover:text-slate-200 hover:bg-white/[0.04] border border-transparent'
                    }`}
                  >
                    <div className="font-medium truncate">{ds.fileName}</div>
                    <div className="mt-0.5 flex items-center justify-between text-[11px] text-slate-500 tabular-nums">
                      <span>{ds.rowCount.toLocaleString()} rows</span>
                      <span
                        className={
                          ds.reliabilityScore >= 80
                            ? 'text-emerald-400'
                            : ds.reliabilityScore >= 60
                            ? 'text-amber-400'
                            : 'text-rose-400'
                        }
                      >
                        {ds.reliabilityScore}/100
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </nav>

      <div className="p-3 border-t border-white/[0.08]">
        <button
          type="button"
          onClick={onGoHome}
          className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-slate-400 hover:text-white hover:bg-white/[0.05] transition-colors cursor-pointer"
        >
          <Home className="w-4 h-4" />
          <span>Back to Landing Page</span>
        </button>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop sidebar */}
      <aside className="hidden lg:block shrink-0 sticky top-0 h-screen">{sidebarBody}</aside>

      {/* Mobile trigger bar */}
      <div className="lg:hidden fixed top-0 inset-x-0 z-30 h-14 px-4 bg-[#060b19]/95 backdrop-blur-md border-b border-white/[0.08] flex items-center justify-between">
        <button
          type="button"
          onClick={() => onSetMobileOpen(true)}
          className="p-2 rounded-lg text-slate-300 hover:text-white hover:bg-white/[0.06] cursor-pointer"
          aria-label="Open navigation menu"
        >
          <Menu className="w-5 h-5" />
        </button>
        <span className="font-display font-bold text-white">IDRI</span>
        <button
          type="button"
          onClick={() => onSelectTab('upload')}
          className="px-3 py-1.5 rounded-lg text-xs font-semibold text-white bg-blue-600 cursor-pointer"
        >
          Upload
        </button>
      </div>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="lg:hidden fixed inset-0 z-40 flex">
          <div
            className="fixed inset-0 bg-black/65 backdrop-blur-xs"
            onClick={() => onSetMobileOpen(false)}
          />
          <div className="relative z-50 h-full">{sidebarBody}</div>
        </div>
      )}
    </>
  );
}
