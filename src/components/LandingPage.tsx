import {
  ArrowRight,
  Database,
  FileSpreadsheet,
  GitCompare,
  Layers,
  ShieldCheck,
  SlidersHorizontal,
} from 'lucide-react';
import { motion } from 'motion/react';
import type { SampleDatasetSpec } from '../../server/engine/samples';

interface LandingPageProps {
  onStartInspection: () => void;
  onOpenDashboard: () => void;
  onRunSample: (sampleKey: SampleDatasetSpec['key']) => void;
  isLoadingSample: boolean;
  totalInspections: number;
}

export function LandingPage({
  onStartInspection,
  onOpenDashboard,
  onRunSample,
  isLoadingSample,
  totalInspections,
}: LandingPageProps) {
  return (
    <div className="min-h-screen idri-backdrop text-slate-100 flex flex-col">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 border-b border-white/[0.08] bg-[#040712]/80 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-6 py-4 flex items-center justify-between gap-8">
          <a
            href="#top"
            className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0"
          >
            IDRI
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-300">
            <a
              href="#capabilities"
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Capabilities
            </a>
            <a
              href="#engine"
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Inspection Engine
            </a>
            <a
              href="#workflow"
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Workflow
            </a>
            <button
              type="button"
              onClick={onOpenDashboard}
              className="hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Dashboard
            </button>
          </nav>

          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={onStartInspection}
              className="px-5 py-2.5 text-sm font-semibold text-white rounded-lg bg-gradient-to-r from-blue-600 to-violet-600 hover:from-blue-500 hover:to-violet-500 transition-all shadow-lg shadow-blue-950/50 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-400"
            >
              Start Inspection
            </button>
          </div>
        </div>
      </header>

      <main id="top" className="flex-1">
        {/* Hero Section */}
        <section className="max-w-7xl mx-auto px-6 pt-16 pb-16 lg:pt-24 lg:pb-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-stretch">
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
              className="lg:col-span-6 flex flex-col justify-center"
            >
              <p className="text-sm font-medium text-blue-400 mb-4 tracking-wide">
                Intelligent Data Reliability Inspector · Automated Quality Assurance
              </p>

              <h1 className="font-display text-[clamp(2.25rem,4vw,3.65rem)] font-bold leading-[1.08] tracking-tight text-white [text-wrap:balance]">
                Trust Your Data Before You Trust Your Decisions.
              </h1>

              <p className="mt-6 text-base sm:text-lg text-slate-300 leading-relaxed max-w-xl">
                Upload any CSV or Excel workbook to uncover missing values, duplicate records,
                statistical and multivariate Isolation Forest outliers, schema inconsistencies, and
                domain violations—while keeping your original file completely untouched.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={onStartInspection}
                  className="inline-flex items-center gap-2.5 px-6 py-3.5 rounded-lg text-sm font-semibold text-white bg-gradient-to-r from-blue-600 to-violet-600 hover:from-blue-500 hover:to-violet-500 transition-all shadow-lg shadow-blue-950/60 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-400"
                >
                  <span>Start Inspection</span>
                  <ArrowRight className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={() => onRunSample('ecommerce')}
                  disabled={isLoadingSample}
                  className="inline-flex items-center gap-2 px-5 py-3.5 rounded-lg text-sm font-medium text-slate-200 border border-white/15 bg-white/[0.03] hover:bg-white/[0.08] hover:border-blue-400/40 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                >
                  <FileSpreadsheet className="w-4 h-4 text-blue-400" />
                  <span>{isLoadingSample ? 'Inspecting Sample...' : 'Inspect Live Sample'}</span>
                </button>
              </div>

              <div className="mt-10 pt-6 border-t border-white/[0.08] flex flex-wrap items-center gap-6 text-xs text-slate-400">
                <span>Supports arbitrary CSV &amp; Excel schemas</span>
                <span aria-hidden="true">·</span>
                <span>Zero-mutation original preservation</span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">
                  {totalInspections} dataset{totalInspections === 1 ? '' : 's'} inspected in workspace
                </span>
              </div>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
              className="lg:col-span-6 flex"
            >
              <div className="relative w-full rounded-2xl overflow-hidden border border-white/[0.1] bg-[#070d1f] shadow-2xl shadow-blue-950/40 min-h-[320px] lg:min-h-[420px]">
                <img
                  src="/src/assets/images/hero_data_inspector_1797267262104.jpg"
                  alt="Isometric translucent sapphire data matrices and inspection grid"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#040712] via-[#040712]/25 to-transparent" />
                <div className="absolute bottom-0 inset-x-0 p-6 flex flex-wrap items-end justify-between gap-4">
                  <div>
                    <p className="text-xs font-medium text-blue-300">
                      6-Layer Diagnostic Pipeline
                    </p>
                    <p className="text-sm text-slate-200 mt-1">
                      Completeness · Uniqueness · Outliers · Consistency · Validity · Patterns
                    </p>
                  </div>
                </div>
              </div>
            </motion.div>
          </div>
        </section>

        {/* Quantitative Mechanism Strip */}
        <section className="max-w-7xl mx-auto px-6 pb-16">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="glass-panel rounded-xl p-5">
              <div className="text-xs text-slate-400">Diagnostic Dimensions</div>
              <div className="mt-2 font-display text-2xl font-bold text-white tabular-nums">
                6 Engines
              </div>
              <div className="mt-1 text-xs text-slate-400">
                Missing, duplicates, IQR &amp; Isolation Forest, types, domain rules, patterns
              </div>
            </div>
            <div className="glass-panel rounded-xl p-5">
              <div className="text-xs text-slate-400">Reliability Scoring</div>
              <div className="mt-2 font-display text-2xl font-bold text-blue-400 tabular-nums">
                0–100 Scale
              </div>
              <div className="mt-1 text-xs text-slate-400">
                Weighted composite across completeness, uniqueness, validity &amp; integrity
              </div>
            </div>
            <div className="glass-panel rounded-xl p-5">
              <div className="text-xs text-slate-400">Approval-First Cleaning</div>
              <div className="mt-2 font-display text-2xl font-bold text-violet-400 tabular-nums">
                100% Reversible
              </div>
              <div className="mt-1 text-xs text-slate-400">
                Original uploaded files stay untouched on disk with full audit trails
              </div>
            </div>
            <div className="glass-panel rounded-xl p-5">
              <div className="text-xs text-slate-400">Supported Formats</div>
              <div className="mt-2 font-display text-2xl font-bold text-white tabular-nums">
                CSV &amp; Excel
              </div>
              <div className="mt-1 text-xs text-slate-400">
                Inspects unseen schemas (.csv, .xlsx, .xls) and exports cleaned CSV &amp; reports
              </div>
            </div>
          </div>
        </section>

        {/* Asymmetric Bento Capabilities Section */}
        <section id="capabilities" className="max-w-7xl mx-auto px-6 py-14 border-t border-white/[0.06]">
          <div className="max-w-2xl mb-10">
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-white [text-wrap:balance]">
              Built for unseen datasets, not rigid templates
            </h2>
            <p className="mt-3 text-slate-300 text-sm sm:text-base">
              Every uploaded file is profiled dynamically—inferring column semantics, statistical
              distributions, and cross-feature anomalies without predefined schema rules.
            </p>
          </div>

          <div id="engine" className="grid grid-cols-1 md:grid-cols-3 gap-5">
            <div className="md:col-span-2 glass-panel glass-panel-hover rounded-2xl p-7 flex flex-col justify-between">
              <div>
                <div className="w-10 h-10 rounded-lg bg-blue-500/15 border border-blue-400/25 flex items-center justify-center text-blue-400 mb-5">
                  <Layers className="w-5 h-5" />
                </div>
                <h3 className="font-display text-xl font-semibold text-white">
                  01. Univariate &amp; Multivariate Anomaly Detection
                </h3>
                <p className="mt-2.5 text-sm text-slate-300 leading-relaxed max-w-2xl">
                  Combines robust Modified Z-Score (Median Absolute Deviation) and Tukey IQR fences
                  with a 32-tree Isolation Forest ensemble over standardized numeric features to spot
                  both extreme spikes and subtle multi-column anomalies.
                </p>
              </div>
              <div className="mt-6 pt-4 border-t border-white/[0.06] flex flex-wrap gap-5 text-xs text-slate-400">
                <span>Modified Z-Score (MAD)</span>
                <span aria-hidden="true">·</span>
                <span>Tukey 1.5x IQR Fences</span>
                <span aria-hidden="true">·</span>
                <span>Isolation Forest Ensemble</span>
              </div>
            </div>

            <div className="glass-panel glass-panel-hover rounded-2xl p-7 flex flex-col justify-between">
              <div>
                <div className="w-10 h-10 rounded-lg bg-violet-500/15 border border-violet-400/25 flex items-center justify-center text-violet-400 mb-5">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <h3 className="font-display text-xl font-semibold text-white">
                  02. Semantic &amp; Format Validation
                </h3>
                <p className="mt-2.5 text-sm text-slate-300 leading-relaxed">
                  Automatically detects malformed emails, impossible calendar dates, non-negative
                  domain breaches (ages, prices, quantities), and sentinel placeholders like -999.
                </p>
              </div>
              <div className="mt-6 pt-4 border-t border-white/[0.06] text-xs text-slate-400">
                Zero hardcoded column lists
              </div>
            </div>

            <div className="glass-panel glass-panel-hover rounded-2xl p-7 flex flex-col justify-between">
              <div>
                <div className="w-10 h-10 rounded-lg bg-blue-500/15 border border-blue-400/25 flex items-center justify-center text-blue-400 mb-5">
                  <GitCompare className="w-5 h-5" />
                </div>
                <h3 className="font-display text-xl font-semibold text-white">
                  03. Inconsistency &amp; Pattern Diagnostics
                </h3>
                <p className="mt-2.5 text-sm text-slate-300 leading-relaxed">
                  Flags mixed text/number columns, fragmented category casing, heterogeneous date
                  formats, frozen consecutive sensor runs, and zero-variance constant fields.
                </p>
              </div>
              <div className="mt-6 pt-4 border-t border-white/[0.06] text-xs text-slate-400">
                Row- and cell-level attribution
              </div>
            </div>

            <div className="md:col-span-2 glass-panel glass-panel-hover rounded-2xl p-7 flex flex-col justify-between">
              <div>
                <div className="w-10 h-10 rounded-lg bg-violet-500/15 border border-violet-400/25 flex items-center justify-center text-violet-400 mb-5">
                  <SlidersHorizontal className="w-5 h-5" />
                </div>
                <h3 className="font-display text-xl font-semibold text-white">
                  04. Human-Approved Remediation &amp; Audit Export
                </h3>
                <p className="mt-2.5 text-sm text-slate-300 leading-relaxed max-w-2xl">
                  Review plain-language explanations for every detected defect, choose imputation or
                  quarantine strategies, approve only the fixes you trust, verify the before-and-after
                  reliability score delta, and export cleaned CSVs and HTML/JSON audit reports.
                </p>
              </div>
              <div className="mt-6 pt-4 border-t border-white/[0.06] flex flex-wrap gap-5 text-xs text-slate-400">
                <span>Before/After Reliability Delta</span>
                <span aria-hidden="true">·</span>
                <span>Cleaned CSV Download</span>
                <span aria-hidden="true">·</span>
                <span>Executive HTML &amp; JSON Reports</span>
              </div>
            </div>
          </div>
        </section>

        {/* Workflow Section */}
        <section id="workflow" className="max-w-7xl mx-auto px-6 py-14 border-t border-white/[0.06]">
          <div className="glass-panel rounded-2xl p-8 md:p-10 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-8">
            <div className="max-w-2xl">
              <div className="flex items-center gap-2 text-blue-400 text-xs font-medium mb-2">
                <Database className="w-4 h-4" />
                <span>End-to-End Inspection Workflow</span>
              </div>
              <h2 className="font-display text-2xl font-bold text-white">
                Ready to inspect your dataset?
              </h2>
              <p className="mt-2 text-sm text-slate-300">
                Upload a CSV or Excel file from your machine or launch one of our built-in messy
                benchmark datasets to explore the interactive analytics dashboard immediately.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={onStartInspection}
                className="px-6 py-3 rounded-lg text-sm font-semibold text-white bg-gradient-to-r from-blue-600 to-violet-600 hover:from-blue-500 hover:to-violet-500 transition-all whitespace-nowrap shrink-0 cursor-pointer"
              >
                Open Inspection Studio
              </button>
              <button
                type="button"
                onClick={onOpenDashboard}
                className="px-5 py-3 rounded-lg text-sm font-medium text-slate-200 border border-white/15 hover:bg-white/[0.06] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                View History
              </button>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-white/[0.08] py-8 px-6">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-400">
          <div>
            Intelligent Data Reliability Inspector (IDRI) · Trust Your Data Before You Trust Your
            Decisions.
          </div>
          <div className="flex items-center gap-6">
            <button
              type="button"
              onClick={onStartInspection}
              className="hover:text-white transition-colors cursor-pointer"
            >
              Upload Dataset
            </button>
            <button
              type="button"
              onClick={onOpenDashboard}
              className="hover:text-white transition-colors cursor-pointer"
            >
              Dashboard
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
