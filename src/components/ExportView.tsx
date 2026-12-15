import { useState } from 'react';
import {
  AlertCircle,
  Download,
  FileCode2,
  FileDown,
  FileSpreadsheet,
  FileText,
  ShieldCheck,
} from 'lucide-react';
import type { DatasetInspection } from '../types/idri';
import { downloadApiFile } from '../utils/download';

interface ExportViewProps {
  inspection: DatasetInspection;
}

export function ExportView({ inspection }: ExportViewProps) {
  const [downloadingKey, setDownloadingKey] = useState<string | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  const baseName = inspection.fileName.replace(/\.[^.]+$/, '');
  const cleanedCsvUrl = `/api/inspections/${encodeURIComponent(inspection.id)}/export/csv?variant=cleaned`;
  const cleanedXlsxUrl = `/api/inspections/${encodeURIComponent(inspection.id)}/export/xlsx`;
  const originalFileUrl = `/api/inspections/${encodeURIComponent(inspection.id)}/export/csv?variant=original`;
  const pdfReportUrl = `/api/inspections/${encodeURIComponent(inspection.id)}/export/report?format=pdf`;
  const htmlReportUrl = `/api/inspections/${encodeURIComponent(inspection.id)}/export/report?format=html`;
  const jsonReportUrl = `/api/inspections/${encodeURIComponent(inspection.id)}/export/report?format=json`;

  const handleDownload = async (key: string, url: string, fallbackName: string) => {
    setDownloadError(null);
    setDownloadingKey(key);
    try {
      await downloadApiFile(url, fallbackName);
    } catch (err) {
      setDownloadError(err instanceof Error ? err.message : 'File download failed.');
    } finally {
      setDownloadingKey(null);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-white">Export Center</h1>
        <p className="text-sm text-slate-400 mt-1">
          Download the cleaned CSV or Excel (.xlsx) output, PDF/HTML/JSON inspection reports, or
          verify the untouched original upload for{' '}
          <span className="text-slate-200">{inspection.fileName}</span>.
        </p>
      </div>

      {downloadError && (
        <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 p-4 flex items-start gap-3 text-sm text-rose-200">
          <AlertCircle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
          <div>{downloadError}</div>
        </div>
      )}

      {/* Original Integrity Banner */}
      {inspection.originalSha256 && (
        <div className="glass-panel rounded-xl px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 text-emerald-400 font-medium">
            <ShieldCheck className="w-4 h-4 shrink-0" />
            <span>Original uploaded file preserved read-only without modification</span>
          </div>
          <div className="font-mono text-slate-400 truncate max-w-full">
            SHA-256: <span className="text-slate-200">{inspection.originalSha256}</span>
          </div>
        </div>
      )}

      {/* Export Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <div className="glass-panel rounded-xl p-6 flex flex-col justify-between">
          <div>
            <div className="w-10 h-10 rounded-lg bg-blue-500/15 border border-blue-400/25 flex items-center justify-center text-blue-400 mb-4">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <h2 className="font-display text-lg font-semibold text-white">
              {inspection.isCleaned
                ? 'Cleaned Dataset (CSV & Excel)'
                : 'Inspected Dataset (CSV & Excel)'}
            </h2>
            <p className="mt-1.5 text-xs text-slate-300 leading-relaxed">
              {inspection.isCleaned
                ? `Exports the remediated dataset (${inspection.rowCount.toLocaleString()} rows × ${inspection.columnCount} columns) with all ${inspection.cleaningAuditLog.length} approved cleaning transformations applied.`
                : 'Exports the active tabular dataset as UTF-8 CSV or Excel (.xlsx). Apply cleaning recommendations first if you want remediated values.'}
            </p>
          </div>
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={downloadingKey !== null}
              onClick={() =>
                void handleDownload(
                  'csv',
                  cleanedCsvUrl,
                  `${baseName}_${inspection.isCleaned ? 'corrected' : 'cleaned'}.csv`
                )
              }
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs font-semibold text-white bg-gradient-to-r from-blue-600 to-violet-600 hover:from-blue-500 hover:to-violet-500 transition-all cursor-pointer disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" />
              <span>
                {downloadingKey === 'csv'
                  ? 'Downloading CSV…'
                  : inspection.isCleaned
                  ? 'Download Corrected Dataset (CSV)'
                  : 'Download CSV'}
              </span>
            </button>

            <button
              type="button"
              disabled={downloadingKey !== null}
              onClick={() =>
                void handleDownload('xlsx', cleanedXlsxUrl, `${baseName}_cleaned.xlsx`)
              }
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs font-medium text-white bg-white/[0.08] border border-white/15 hover:bg-white/[0.14] transition-colors cursor-pointer disabled:opacity-50"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-blue-400" />
              <span>
                {downloadingKey === 'xlsx'
                  ? 'Downloading Excel…'
                  : `Download ${inspection.isCleaned ? 'Cleaned Excel (.xlsx)' : 'Excel (.xlsx)'}`}
              </span>
            </button>

            <button
              type="button"
              disabled={downloadingKey !== null}
              onClick={() =>
                void handleDownload(
                  'original',
                  originalFileUrl,
                  `${baseName}_original.${inspection.fileType}`
                )
              }
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs font-medium text-slate-200 border border-white/15 hover:bg-white/[0.07] transition-colors cursor-pointer disabled:opacity-50"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
              <span>
                {downloadingKey === 'original' ? 'Downloading…' : 'Original Untouched File'}
              </span>
            </button>
          </div>
        </div>

        <div className="glass-panel rounded-xl p-6 flex flex-col justify-between">
          <div>
            <div className="w-10 h-10 rounded-lg bg-violet-500/15 border border-violet-400/25 flex items-center justify-center text-violet-400 mb-4">
              <FileText className="w-5 h-5" />
            </div>
            <h2 className="font-display text-lg font-semibold text-white">
              Inspection Audit Reports
            </h2>
            <p className="mt-1.5 text-xs text-slate-300 leading-relaxed">
              Includes overall reliability score ({inspection.reliability.overallScore}/100),
              transparent score formula, before/after comparison, column quality metrics,
              explainable anomaly samples, and the cleaning audit trail.
            </p>
          </div>
          <div className="mt-6 flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={downloadingKey !== null}
              onClick={() =>
                void handleDownload('pdf', pdfReportUrl, `${baseName}_inspection_report.pdf`)
              }
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs font-semibold text-white bg-gradient-to-r from-blue-600 to-violet-600 hover:from-blue-500 hover:to-violet-500 transition-all cursor-pointer disabled:opacity-50"
            >
              <FileDown className="w-3.5 h-3.5" />
              <span>{downloadingKey === 'pdf' ? 'Generating PDF…' : 'Download PDF Report'}</span>
            </button>

            <button
              type="button"
              disabled={downloadingKey !== null}
              onClick={() =>
                void handleDownload('html', htmlReportUrl, `${baseName}_inspection_report.html`)
              }
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs font-medium text-white bg-white/[0.08] border border-white/15 hover:bg-white/[0.14] transition-colors cursor-pointer disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{downloadingKey === 'html' ? 'Downloading…' : 'HTML Report'}</span>
            </button>

            <button
              type="button"
              disabled={downloadingKey !== null}
              onClick={() =>
                void handleDownload('json', jsonReportUrl, `${baseName}_inspection_report.json`)
              }
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs font-medium text-slate-200 border border-white/15 hover:bg-white/[0.07] transition-colors cursor-pointer disabled:opacity-50"
            >
              <FileCode2 className="w-3.5 h-3.5 text-blue-400" />
              <span>{downloadingKey === 'json' ? 'Downloading…' : 'JSON Audit'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Cleaning Audit Trail */}
      {inspection.cleaningAuditLog.length > 0 && (
        <div className="glass-panel rounded-xl overflow-hidden">
          <div className="p-5 border-b border-white/[0.08]">
            <h2 className="font-display text-base font-semibold text-white">
              Applied Cleaning Audit Log
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Deterministic record of every transformation executed on the working copy
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-white/[0.08] text-slate-400 bg-white/[0.02]">
                  <th className="py-3 px-5">Operation</th>
                  <th className="py-3 px-4">Target Columns</th>
                  <th className="py-3 px-4 text-right">Cells / Rows Updated</th>
                  <th className="py-3 px-5 text-right">Applied At</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06] font-mono tabular-nums">
                {inspection.cleaningAuditLog.map((entry, idx) => (
                  <tr key={`${entry.id}-${idx}`} className="hover:bg-white/[0.03]">
                    <td className="py-3 px-5 font-sans text-white font-medium">{entry.title}</td>
                    <td className="py-3 px-4 text-blue-300">{entry.targetColumns.join(', ')}</td>
                    <td className="py-3 px-4 text-right text-emerald-400">{entry.rowsAffected}</td>
                    <td className="py-3 px-5 text-right text-slate-400">
                      {new Date(entry.timestamp).toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Correction History Log */}
      {(inspection.correctionHistory?.length ?? 0) > 0 && (
        <div className="glass-panel rounded-xl overflow-hidden">
          <div className="p-5 border-b border-white/[0.08]">
            <h2 className="font-display text-base font-semibold text-white">
              Correction History
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Audit trail of cell-level edits, duplicate removals, and cleaning updates
            </p>
          </div>
          <div className="overflow-x-auto max-h-64">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-white/[0.08] text-slate-400 bg-white/[0.02]">
                  <th className="py-3 px-5 font-mono">Row #</th>
                  <th className="py-3 px-4">Column</th>
                  <th className="py-3 px-4">Old Value</th>
                  <th className="py-3 px-4">New Value</th>
                  <th className="py-3 px-4">Reason</th>
                  <th className="py-3 px-5 text-right">Corrected At</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06] font-mono tabular-nums">
                {[...(inspection.correctionHistory ?? [])].reverse().map((entry) => (
                  <tr key={entry.id} className="hover:bg-white/[0.03]">
                    <td className="py-2.5 px-5 text-slate-300">#{entry.rowIndex + 1}</td>
                    <td className="py-2.5 px-4 text-blue-300">{entry.column}</td>
                    <td className="py-2.5 px-4 text-rose-300 max-w-[160px] truncate">
                      {entry.oldValue}
                    </td>
                    <td className="py-2.5 px-4 text-emerald-300 max-w-[160px] truncate">
                      {entry.newValue}
                    </td>
                    <td className="py-2.5 px-4 font-sans text-slate-300">{entry.reason}</td>
                    <td className="py-2.5 px-5 text-right text-slate-400 whitespace-nowrap">
                      {new Date(entry.timestamp).toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Active Output Preview */}
      <div className="glass-panel rounded-xl overflow-hidden">
        <div className="p-5 border-b border-white/[0.08] flex items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-semibold text-white">
              Active Output Data Preview
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              First {Math.min(25, inspection.previewRows.length)} rows of the downloadable CSV
            </p>
          </div>
        </div>
        <div className="overflow-x-auto max-h-80">
          <table className="w-full text-left border-collapse text-xs font-mono tabular-nums">
            <thead className="sticky top-0 bg-[#0b1224] border-b border-white/[0.1]">
              <tr>
                <th className="py-2.5 px-3 text-slate-500">#</th>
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
                  <td className="py-2 px-3 text-slate-500">{rIdx + 1}</td>
                  {inspection.columns.map((col) => {
                    const v = row[col] ?? '';
                    return (
                      <td
                        key={col}
                        className={`py-2 px-3 whitespace-nowrap max-w-[200px] truncate ${
                          v.trim() === '' ? 'text-amber-400/75 italic' : 'text-slate-300'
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
    </div>
  );
}
