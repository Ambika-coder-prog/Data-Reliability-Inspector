import { useCallback, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  FileSpreadsheet,
  Play,
  Shield,
  UploadCloud,
  X,
} from 'lucide-react';
import Papa from 'papaparse';
import * as XLSX from 'xlsx';
import type { SampleDatasetSpec } from '../../server/engine/samples';

interface UploadViewProps {
  onInspectFile: (file: File) => Promise<void>;
  onRunSample: (key: SampleDatasetSpec['key']) => Promise<void>;
  samples: SampleDatasetSpec[];
  isInspecting: boolean;
  isLoadingSample: string | null;
  errorMessage: string | null;
}

interface FilePreviewData {
  headers: string[];
  rows: string[][];
  totalPreviewRows: number;
}

export function UploadView({
  onInspectFile,
  onRunSample,
  samples,
  isInspecting,
  isLoadingSample,
  errorMessage,
}: UploadViewProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<FilePreviewData | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);

  const parsePreview = useCallback(async (file: File) => {
    setPreviewError(null);
    const lower = file.name.toLowerCase();
    if (
      !lower.endsWith('.csv') &&
      !lower.endsWith('.tsv') &&
      !lower.endsWith('.xlsx') &&
      !lower.endsWith('.xls')
    ) {
      setPreviewError(
        `Unsupported file "${file.name}". Please upload a valid .csv, .tsv, .xlsx, or .xls file.`
      );
      setSelectedFile(null);
      setPreview(null);
      return;
    }

    if (file.size === 0) {
      setPreviewError(`The selected file "${file.name}" is empty (0 bytes).`);
      setSelectedFile(null);
      setPreview(null);
      return;
    }

    if (file.size > 25 * 1024 * 1024) {
      setPreviewError(
        `File "${file.name}" (${(file.size / (1024 * 1024)).toFixed(1)} MB) exceeds the 25 MB upload limit.`
      );
      setSelectedFile(null);
      setPreview(null);
      return;
    }

    try {
      const fileBytes = await file.arrayBuffer();
      const memoryFile = new File([fileBytes], file.name, {
        type: file.type || (lower.endsWith('.csv') ? 'text/csv' : 'application/octet-stream'),
        lastModified: file.lastModified,
      });

      if (lower.endsWith('.xlsx') || lower.endsWith('.xls')) {
        let wb: XLSX.WorkBook;
        try {
          wb = XLSX.read(fileBytes, { type: 'array', raw: false });
        } catch {
          throw new Error(`Invalid or corrupted Excel workbook "${file.name}".`);
        }
        const sheetName = wb.SheetNames.find((n) => wb.Sheets[n]?.['!ref']);
        if (!sheetName) throw new Error('Excel workbook contains no readable worksheets.');
        const sheet = wb.Sheets[sheetName];
        const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
          header: 1,
          defval: '',
          blankrows: false,
        });
        if (matrix.length < 2) {
          throw new Error('Spreadsheet needs at least a header row and one data row.');
        }
        const headers = (matrix[0] ?? []).map((h, i) => String(h || `column_${i + 1}`));
        const rows = matrix
          .slice(1, 21)
          .map((r) => headers.map((_, i) => String((r as unknown[])[i] ?? '')));
        setSelectedFile(memoryFile);
        setPreview({
          headers,
          rows,
          totalPreviewRows: Math.max(0, matrix.length - 1),
        });
      } else {
        const sampleBytes = new Uint8Array(fileBytes.slice(0, 4096));
        if (sampleBytes.includes(0)) {
          throw new Error(
            `File "${file.name}" appears to contain binary bytes rather than plain UTF-8 CSV text.`
          );
        }
        const text = new TextDecoder('utf-8', { fatal: false }).decode(fileBytes);
        if (text.trim().length === 0) {
          throw new Error(`File "${file.name}" contains only whitespace.`);
        }
        const parsed = Papa.parse<string[]>(text, {
          header: false,
          skipEmptyLines: 'greedy',
          preview: 25,
        });
        const matrix = parsed.data;
        if (matrix.length < 2) throw new Error('CSV needs at least a header row and one data row.');
        const headers = (matrix[0] ?? []).map((h, i) => String(h || `column_${i + 1}`));
        const rows = matrix.slice(1, 21).map((r) => headers.map((_, i) => String(r[i] ?? '')));
        setSelectedFile(memoryFile);
        setPreview({
          headers,
          rows,
          totalPreviewRows: Math.max(0, matrix.length - 1),
        });
      }
    } catch (err) {
      setPreviewError(err instanceof Error ? err.message : 'Could not parse the selected file.');
      setSelectedFile(null);
      setPreview(null);
    }
  }, []);

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    const file = e.dataTransfer.files?.[0];
    if (file) void parsePreview(file);
  };

  const handleClear = () => {
    setSelectedFile(null);
    setPreview(null);
    setPreviewError(null);
    if (inputRef.current) inputRef.current.value = '';
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-white">Upload Dataset</h1>
        <p className="text-sm text-slate-400 mt-1">
          Drop any unseen CSV or Excel file to preview its schema and launch the 6-engine
          reliability inspection.
        </p>
      </div>

      {(errorMessage || previewError) && (
        <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 p-4 flex items-start gap-3 text-sm text-rose-200">
          <AlertCircle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
          <div>{previewError || errorMessage}</div>
        </div>
      )}

      {/* Drag & Drop Zone */}
      <div
        onDragEnter={(e) => {
          e.preventDefault();
          setDragActive(true);
        }}
        onDragOver={(e) => {
          e.preventDefault();
          setDragActive(true);
        }}
        onDragLeave={(e) => {
          e.preventDefault();
          setDragActive(false);
        }}
        onDrop={handleDrop}
        className={`glass-panel rounded-2xl p-8 md:p-10 text-center transition-all border-2 border-dashed ${
          dragActive
            ? 'border-blue-400 bg-blue-500/10'
            : 'border-white/[0.14] hover:border-blue-400/40'
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          accept=".csv,.tsv,.xlsx,.xls"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void parsePreview(file);
          }}
        />

        <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-blue-500/20 to-violet-500/20 border border-blue-400/25 flex items-center justify-center mx-auto mb-4 text-blue-400">
          <UploadCloud className="w-6 h-6" />
        </div>

        <h2 className="font-display text-lg font-semibold text-white">
          {selectedFile ? selectedFile.name : 'Drag & drop your CSV or Excel file here'}
        </h2>
        <p className="text-xs text-slate-400 mt-1.5 max-w-md mx-auto">
          Supports <span className="font-mono text-slate-300">.csv</span>,{' '}
          <span className="font-mono text-slate-300">.xlsx</span>, and{' '}
          <span className="font-mono text-slate-300">.xls</span> up to 25 MB. Original files are
          stored read-only and never modified.
        </p>

        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="px-4 py-2.5 rounded-lg text-xs font-semibold text-slate-200 border border-white/15 bg-white/[0.04] hover:bg-white/[0.08] transition-colors cursor-pointer"
          >
            {selectedFile ? 'Choose Different File' : 'Browse Local Files'}
          </button>

          {selectedFile && (
            <>
              <button
                type="button"
                disabled={isInspecting}
                onClick={() => void onInspectFile(selectedFile)}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg text-xs font-semibold text-white bg-gradient-to-r from-blue-600 to-violet-600 hover:from-blue-500 hover:to-violet-500 transition-all cursor-pointer disabled:opacity-50"
              >
                <Play className="w-3.5 h-3.5" />
                <span>{isInspecting ? 'Inspecting Dataset…' : 'Run Reliability Inspection'}</span>
              </button>

              <button
                type="button"
                onClick={handleClear}
                className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-lg text-xs text-slate-400 hover:text-white transition-colors cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                <span>Clear</span>
              </button>
            </>
          )}
        </div>

        <div className="mt-5 flex items-center justify-center gap-2 text-[11px] text-slate-400">
          <Shield className="w-3.5 h-3.5 text-blue-400" />
          <span>Original uploaded bytes remain untouched during all cleaning operations.</span>
        </div>
      </div>

      {/* Live File Preview */}
      {selectedFile && preview && (
        <div className="glass-panel rounded-xl overflow-hidden">
          <div className="p-4 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-400" />
              <span className="text-sm font-semibold text-white">File Preview</span>
              <span className="text-xs text-slate-400 font-mono tabular-nums">
                {preview.headers.length} columns · {(selectedFile.size / 1024).toFixed(1)} KB ·
                Showing first {preview.rows.length} rows
              </span>
            </div>
            <button
              type="button"
              disabled={isInspecting}
              onClick={() => void onInspectFile(selectedFile)}
              className="px-4 py-1.5 rounded-lg text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 transition-colors cursor-pointer disabled:opacity-50"
            >
              {isInspecting ? 'Running Engine…' : 'Start Full Inspection'}
            </button>
          </div>
          <div className="overflow-x-auto max-h-80">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="sticky top-0 bg-[#0b1224] border-b border-white/[0.1]">
                <tr>
                  <th className="py-2.5 px-3 text-slate-500 font-mono">#</th>
                  {preview.headers.map((h, i) => (
                    <th key={`${h}-${i}`} className="py-2.5 px-3 font-medium text-slate-200 whitespace-nowrap">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06] font-mono">
                {preview.rows.map((row, rIdx) => (
                  <tr key={rIdx} className="hover:bg-white/[0.03]">
                    <td className="py-2 px-3 text-slate-500 tabular-nums">{rIdx + 1}</td>
                    {row.map((cell, cIdx) => (
                      <td
                        key={cIdx}
                        className={`py-2 px-3 whitespace-nowrap max-w-[220px] truncate ${
                          cell.trim() === '' ? 'text-amber-400/80 italic' : 'text-slate-300'
                        }`}
                      >
                        {cell.trim() === '' ? '(empty)' : cell}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Sample Datasets Section */}
      <div className="pt-2">
        <h2 className="font-display text-base font-semibold text-white mb-1">
          Or Test With Realistic Benchmark Datasets
        </h2>
        <p className="text-xs text-slate-400 mb-4">
          Each sample generates an actual raw CSV with real structural defects and runs through the
          exact same inspection engine.
        </p>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {samples.map((s) => (
            <div
              key={s.key}
              className="glass-panel glass-panel-hover rounded-xl p-5 flex flex-col justify-between"
            >
              <div>
                <div className="flex items-center gap-2 text-blue-400 mb-2">
                  <FileSpreadsheet className="w-4 h-4" />
                  <span className="text-xs font-mono">{s.fileName}</span>
                </div>
                <h3 className="font-display text-base font-semibold text-white">{s.name}</h3>
                <p className="mt-2 text-xs text-slate-300 leading-relaxed">{s.description}</p>
              </div>
              <div className="mt-5 pt-3 border-t border-white/[0.06] flex items-center justify-between gap-2">
                <span className="text-xs text-slate-400 font-mono tabular-nums">
                  {s.rows} × {s.columns}
                </span>
                <button
                  type="button"
                  disabled={isLoadingSample !== null || isInspecting}
                  onClick={() => void onRunSample(s.key)}
                  className="px-3.5 py-1.5 rounded-lg text-xs font-semibold text-white bg-blue-600/80 hover:bg-blue-500 transition-colors cursor-pointer disabled:opacity-50"
                >
                  {isLoadingSample === s.key ? 'Inspecting…' : 'Inspect Sample'}
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
