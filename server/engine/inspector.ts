import crypto from 'crypto';
import Papa from 'papaparse';
import * as XLSX from 'xlsx';
import type {
  CellIssue,
  CleaningActionType,
  CleaningAuditEntry,
  CleaningPreviewDiff,
  CleaningPreviewResult,
  CleaningRecommendation,
  ColumnProfile,
  CustomValidationRule,
  DatasetInspection,
  DuplicateGroup,
  HeatmapRowSegment,
  HistogramBin,
  InferredColumnType,
  IssueCategory,
  IssueSeverity,
  IssueSummaryCounts,
  ProblematicRow,
  ReliabilityBreakdown,
  ReliabilityFormulaItem,
} from '../../src/types/idri';
import {
  canSuggestMissingValue,
  getExpectedConstraintLabel,
} from '../../src/utils/cellValidation.ts';

const MISSING_TOKENS = new Set([
  '',
  'null',
  'na',
  'n/a',
  'nan',
  'none',
  'undefined',
  '?',
  '-',
  '--',
  'nil',
  '#n/a',
  'missing',
]);

const SENTINEL_NUMBERS = new Set([-999, -9999, -99, 9999, 99999, 999999]);

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/i;
const URL_RE = /^(https?:\/\/)?([\w-]+\.)+[\w-]{2,}(\/[^\s]*)?$/i;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}(?:[T\s]\d{2}:\d{2}(?::\d{2})?(?:\.\d+)?Z?)?$/;
const US_DATE_RE = /^\d{1,2}\/\d{1,2}\/\d{2,4}$/;
const EU_DATE_RE = /^\d{1,2}-\d{1,2}-\d{4}$/;

export interface ParsedDataset {
  columns: string[];
  rows: Array<Record<string, string>>;
  fileType: 'csv' | 'xlsx' | 'xls';
}

export function isMissingValue(raw: string | undefined | null): boolean {
  if (raw === undefined || raw === null) return true;
  const trimmed = String(raw).trim();
  return MISSING_TOKENS.has(trimmed.toLowerCase());
}

function parseStrictNumber(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed || isMissingValue(trimmed)) return null;
  const normalized = trimmed.replace(/[$,\s]/g, '');
  if (!/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(normalized)) return null;
  const num = Number(normalized);
  return Number.isFinite(num) ? num : null;
}

const SLASH_YMD_RE = /^\d{4}\/\d{1,2}\/\d{1,2}$/;

function detectDateFormat(raw: string): 'iso' | 'us' | 'eu' | 'slash_ymd' | 'text_date' | null {
  const t = raw.trim();
  if (ISO_DATE_RE.test(t)) return 'iso';
  if (SLASH_YMD_RE.test(t)) return 'slash_ymd';
  if (US_DATE_RE.test(t)) return 'us';
  if (EU_DATE_RE.test(t)) return 'eu';
  if (/^[A-Za-z]{3,9}\s+\d{1,2},?\s+\d{4}$/.test(t) && !Number.isNaN(Date.parse(t))) {
    return 'text_date';
  }
  return null;
}

function validateCalendarDate(raw: string): { valid: boolean; iso?: string } {
  const t = raw.trim();
  let year = 0;
  let month = 0;
  let day = 0;
  let timeSuffix = '';

  const isoMatch = t.match(/^(\d{4})-(\d{2})-(\d{2})(.*)$/);
  const slashYmdMatch = t.match(/^(\d{4})\/(\d{1,2})\/(\d{1,2})$/);
  const usMatch = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
  const euMatch = t.match(/^(\d{1,2})-(\d{1,2})-(\d{4})$/);

  if (isoMatch) {
    year = Number(isoMatch[1]);
    month = Number(isoMatch[2]);
    day = Number(isoMatch[3]);
    timeSuffix = isoMatch[4] || '';
  } else if (slashYmdMatch) {
    year = Number(slashYmdMatch[1]);
    month = Number(slashYmdMatch[2]);
    day = Number(slashYmdMatch[3]);
  } else if (usMatch) {
    const p1 = Number(usMatch[1]);
    const p2 = Number(usMatch[2]);
    // Support DD/MM/YYYY if first component exceeds 12 and second is <= 12
    if (p1 > 12 && p2 <= 12) {
      day = p1;
      month = p2;
    } else {
      month = p1;
      day = p2;
    }
    year = Number(usMatch[3]);
    if (year < 100) year += year >= 70 ? 1900 : 2000;
  } else if (euMatch) {
    day = Number(euMatch[1]);
    month = Number(euMatch[2]);
    year = Number(euMatch[3]);
  } else {
    const parsed = Date.parse(t);
    if (Number.isNaN(parsed)) return { valid: false };
    const d = new Date(parsed);
    return { valid: true, iso: d.toISOString().slice(0, 10) };
  }

  if (month < 1 || month > 12 || day < 1 || day > 31 || year < 1850 || year > 2100) {
    return { valid: false };
  }
  const dt = new Date(Date.UTC(year, month - 1, day));
  if (
    dt.getUTCFullYear() !== year ||
    dt.getUTCMonth() !== month - 1 ||
    dt.getUTCDate() !== day
  ) {
    return { valid: false };
  }
  const isoDate = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}${timeSuffix}`;
  return { valid: true, iso: isoDate };
}

function normalizeBooleanToken(raw: string): 'true' | 'false' | null {
  const l = raw.trim().toLowerCase();
  if (['true', 'yes', 'y', '1'].includes(l)) return 'true';
  if (['false', 'no', 'n', '0'].includes(l)) return 'false';
  return null;
}

function booleanStyle(raw: string): 'yesno' | 'truefalse' | 'binary' | null {
  const l = raw.trim().toLowerCase();
  if (l === 'yes' || l === 'no') return 'yesno';
  if (l === 'true' || l === 'false') return 'truefalse';
  if (l === '1' || l === '0') return 'binary';
  return null;
}

function medianOf(sorted: number[]): number {
  if (sorted.length === 0) return 0;
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

function quantileOf(sorted: number[], q: number): number {
  if (sorted.length === 0) return 0;
  const pos = (sorted.length - 1) * q;
  const base = Math.floor(pos);
  const rest = pos - base;
  if (sorted[base + 1] !== undefined) {
    return sorted[base] + rest * (sorted[base + 1] - sorted[base]);
  }
  return sorted[base];
}

function sanitizeColumnHeaders(rawHeaders: string[]): string[] {
  const seen = new Map<string, number>();
  return rawHeaders.map((h, idx) => {
    const base = (h ?? '').toString().trim() || `column_${idx + 1}`;
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    return count === 0 ? base : `${base}_${count + 1}`;
  });
}

function looksBinaryText(buffer: Buffer): boolean {
  const sample = buffer.subarray(0, Math.min(buffer.length, 4096));
  if (sample.includes(0)) return true;
  let weird = 0;
  for (let i = 0; i < sample.length; i++) {
    const b = sample[i];
    if (b < 9 || (b > 13 && b < 32)) weird++;
  }
  return sample.length > 0 && weird / sample.length > 0.12;
}

export function parseDatasetBuffer(buffer: Buffer, fileName: string): ParsedDataset {
  if (!buffer || buffer.length === 0) {
    throw new Error('The uploaded file is empty (0 bytes). Please upload a valid CSV or Excel file.');
  }

  const lower = fileName.toLowerCase();
  if (
    !lower.endsWith('.csv') &&
    !lower.endsWith('.tsv') &&
    !lower.endsWith('.xlsx') &&
    !lower.endsWith('.xls')
  ) {
    throw new Error('Unsupported file extension. Only .csv, .tsv, .xlsx, and .xls files are supported.');
  }

  let rawMatrix: string[][] = [];
  let fileType: 'csv' | 'xlsx' | 'xls' = 'csv';

  if (lower.endsWith('.xlsx') || lower.endsWith('.xls')) {
    fileType = lower.endsWith('.xls') ? 'xls' : 'xlsx';
    let workbook: XLSX.WorkBook;
    try {
      workbook = XLSX.read(buffer, { type: 'buffer', raw: false });
    } catch {
      throw new Error(
        `Invalid or corrupted ${fileType.toUpperCase()} workbook. Ensure the file is a valid Excel spreadsheet.`
      );
    }

    const firstSheetName = workbook.SheetNames.find((name) => {
      const s = workbook.Sheets[name];
      return s && s['!ref'];
    });
    if (!firstSheetName) {
      throw new Error('The uploaded Excel workbook contains no readable worksheets or cells.');
    }
    const sheet = workbook.Sheets[firstSheetName];
    const sheetRows = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
      header: 1,
      defval: '',
      blankrows: false,
    });
    rawMatrix = sheetRows.map((row) =>
      Array.isArray(row) ? row.map((cell) => (cell === null || cell === undefined ? '' : String(cell))) : []
    );
  } else {
    if (looksBinaryText(buffer)) {
      throw new Error(
        'The uploaded CSV/TSV file appears to contain binary or corrupted data rather than UTF-8 tabular text.'
      );
    }
    const text = buffer.toString('utf8').replace(/^\uFEFF/, '');
    if (text.trim().length === 0) {
      throw new Error('The uploaded CSV file contains only whitespace and no tabular data.');
    }
    const parsed = Papa.parse<string[]>(text, {
      header: false,
      skipEmptyLines: 'greedy',
    });
    if (parsed.errors.length > 0 && parsed.data.length === 0) {
      throw new Error(`Unable to parse CSV file: ${parsed.errors[0].message}`);
    }
    rawMatrix = parsed.data.map((r) =>
      Array.isArray(r) ? r.map((c) => (c === null || c === undefined ? '' : String(c))) : []
    );
  }

  if (rawMatrix.length < 2) {
    throw new Error('Dataset must contain a header row and at least one data row.');
  }

  const maxCols = Math.max(...rawMatrix.map((r) => r.length));
  if (maxCols === 0) {
    throw new Error('No columns were detected in the uploaded dataset.');
  }
  if (maxCols > 250) {
    throw new Error('Dataset exceeds the 250-column maximum supported by the interactive inspector.');
  }

  const headerRow = Array.from({ length: maxCols }, (_, i) => rawMatrix[0][i] ?? '');
  const columns = sanitizeColumnHeaders(headerRow);

  const rows: Array<Record<string, string>> = [];
  for (let r = 1; r < rawMatrix.length; r++) {
    const rawRow = rawMatrix[r];
    if (!rawRow || rawRow.every((c) => c.trim() === '')) continue;
    const obj: Record<string, string> = {};
    for (let c = 0; c < columns.length; c++) {
      obj[columns[c]] = rawRow[c] !== undefined && rawRow[c] !== null ? String(rawRow[c]) : '';
    }
    rows.push(obj);
  }

  if (rows.length === 0) {
    throw new Error('Dataset contains headers but zero non-empty data rows.');
  }

  return { columns, rows, fileType };
}

function inferColumnType(colName: string, nonNullValues: string[]): InferredColumnType {
  if (nonNullValues.length === 0) return 'text';
  const total = nonNullValues.length;
  const lowerName = colName.toLowerCase();

  let numCount = 0;
  let emailCount = 0;
  let urlCount = 0;
  let dateCount = 0;
  let boolCount = 0;
  let totalLen = 0;

  for (const val of nonNullValues) {
    const t = val.trim();
    totalLen += t.length;
    if (parseStrictNumber(t) !== null) numCount++;
    if (EMAIL_RE.test(t)) emailCount++;
    if (URL_RE.test(t) && (t.includes('http') || t.includes('www.') || /\.[a-z]{2,}\//i.test(t))) {
      urlCount++;
    }
    if (detectDateFormat(t) !== null) dateCount++;
    if (normalizeBooleanToken(t) !== null && t.toLowerCase() !== '1' && t.toLowerCase() !== '0') {
      boolCount++;
    } else if (t === '1' || t === '0') {
      boolCount += 0.5;
    }
  }

  if (lowerName.includes('email') || emailCount / total >= 0.6) return 'email';
  if (lowerName.includes('url') || lowerName.includes('website') || urlCount / total >= 0.6) {
    return 'url';
  }
  if (
    dateCount / total >= 0.6 ||
    ((lowerName.includes('date') ||
      lowerName.endsWith('_at') ||
      lowerName.includes('timestamp') ||
      lowerName === 'dob') &&
      dateCount / total >= 0.4)
  ) {
    return 'date';
  }
  if (
    boolCount / total >= 0.8 &&
    !(numCount / total >= 0.9 && !lowerName.startsWith('is_') && !lowerName.startsWith('has_'))
  ) {
    return 'boolean';
  }
  if (numCount / total >= 0.75) {
    const isExplicitEntityId =
      /(^|_)(student_id|roll_no|patient_id|user_id|order_id|reading_id|record_id|employee_id)$|^id$|uuid/i.test(
        lowerName
      );
    const idDistinctRatio = new Set(nonNullValues.map((v) => v.trim())).size / total;
    if (
      (isExplicitEntityId && idDistinctRatio >= 0.55) ||
      (/(^|_)id$|uuid|code$/i.test(lowerName) && idDistinctRatio > 0.85)
    ) {
      return 'identifier';
    }
    return 'numeric';
  }

  const distinctRatio = new Set(nonNullValues.map((v) => v.trim().toLowerCase())).size / total;
  if (
    (/(^|_)id$|uuid|sku|account_no|order_no|reading_id|patient_id|student_id|roll_no/i.test(
      lowerName
    ) &&
      distinctRatio >= 0.55) ||
    (distinctRatio > 0.94 &&
      total >= 15 &&
      totalLen / total < 28 &&
      !/\s/.test(nonNullValues[0].trim()))
  ) {
    return 'identifier';
  }

  if (
    distinctRatio <= 0.45 ||
    new Set(nonNullValues.map((v) => v.trim().toLowerCase())).size <= 25
  ) {
    return 'categorical';
  }

  return 'text';
}

function computeMultivariateIsolationScores(vectors: number[][], seed = 1337): number[] {
  const n = vectors.length;
  const dims = vectors[0]?.length ?? 0;
  if (n < 15 || dims < 2) return new Array(n).fill(0);

  let s = seed;
  const rand = () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };

  const sampleSize = Math.min(128, n);
  const maxDepth = Math.ceil(Math.log2(sampleSize));
  const numTrees = 32;

  const cFactor = (m: number): number => {
    if (m <= 1) return 0;
    if (m === 2) return 1;
    const h = Math.log(m - 1) + 0.5772156649;
    return 2 * h - (2 * (m - 1)) / m;
  };

  interface ITreeNode {
    feature?: number;
    split?: number;
    left?: ITreeNode;
    right?: ITreeNode;
    size?: number;
  }

  const buildTree = (indices: number[], depth: number): ITreeNode => {
    if (depth >= maxDepth || indices.length <= 1) {
      return { size: indices.length };
    }
    const feat = Math.floor(rand() * dims);
    let minV = Infinity;
    let maxV = -Infinity;
    for (const idx of indices) {
      const v = vectors[idx][feat];
      if (v < minV) minV = v;
      if (v > maxV) maxV = v;
    }
    if (!Number.isFinite(minV) || maxV - minV < 1e-9) {
      return { size: indices.length };
    }
    const split = minV + rand() * (maxV - minV);
    const leftIdx: number[] = [];
    const rightIdx: number[] = [];
    for (const idx of indices) {
      if (vectors[idx][feat] < split) leftIdx.push(idx);
      else rightIdx.push(idx);
    }
    return {
      feature: feat,
      split,
      left: buildTree(leftIdx, depth + 1),
      right: buildTree(rightIdx, depth + 1),
    };
  };

  const pathLength = (vec: number[], node: ITreeNode, depth: number): number => {
    if (node.size !== undefined || node.feature === undefined || node.split === undefined) {
      return depth + cFactor(node.size ?? 1);
    }
    if (vec[node.feature] < node.split) {
      return node.left ? pathLength(vec, node.left, depth + 1) : depth + 1;
    }
    return node.right ? pathLength(vec, node.right, depth + 1) : depth + 1;
  };

  const trees: ITreeNode[] = [];
  const allIdx = Array.from({ length: n }, (_, i) => i);
  for (let t = 0; t < numTrees; t++) {
    const shuffled = [...allIdx];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    trees.push(buildTree(shuffled.slice(0, sampleSize), 0));
  }

  const cN = cFactor(sampleSize);
  return vectors.map((vec) => {
    let avgDepth = 0;
    for (const tree of trees) {
      avgDepth += pathLength(vec, tree, 0);
    }
    avgDepth /= numTrees;
    return cN > 0 ? Math.pow(2, -avgDepth / cN) : 0;
  });
}

function buildHistogram(
  values: number[],
  lowerFence: number,
  upperFence: number
): HistogramBin[] {
  if (values.length === 0) return [];
  const min = Math.min(...values);
  const max = Math.max(...values);
  if (Math.abs(max - min) < 1e-9) {
    return [{ bin: min.toFixed(2), count: values.length, isOutlierBin: false }];
  }
  const binsCount = Math.min(10, Math.max(5, Math.ceil(Math.sqrt(values.length))));
  const step = (max - min) / binsCount;
  const counts = new Array(binsCount).fill(0);

  for (const v of values) {
    let idx = Math.floor((v - min) / step);
    if (idx >= binsCount) idx = binsCount - 1;
    if (idx < 0) idx = 0;
    counts[idx]++;
  }

  return counts.map((count, i) => {
    const start = min + i * step;
    const end = start + step;
    const center = (start + end) / 2;
    const fmt =
      Math.abs(max) >= 100 ? (n: number) => Math.round(n).toString() : (n: number) => n.toFixed(1);
    return {
      bin: `${fmt(start)}–${fmt(end)}`,
      count,
      isOutlierBin: center < lowerFence || center > upperFence,
    };
  });
}

const SEVERITY_RANK: Record<IssueSeverity, number> = {
  critical: 4,
  high: 3,
  medium: 2,
  low: 1,
};

function higherSeverity(a: IssueSeverity, b: IssueSeverity): IssueSeverity {
  return SEVERITY_RANK[a] >= SEVERITY_RANK[b] ? a : b;
}

function computeGrade(score: number): ReliabilityBreakdown['grade'] {
  if (score >= 90) return 'Excellent';
  if (score >= 78) return 'Good';
  if (score >= 62) return 'Fair';
  if (score >= 45) return 'At Risk';
  return 'Critical';
}

export function inspectDataset(params: {
  id?: string;
  fileName: string;
  fileType: 'csv' | 'xlsx' | 'xls';
  fileSizeBytes: number;
  originalStoredName: string;
  originalSha256?: string;
  columns: string[];
  rows: Array<Record<string, string>>;
  customRules?: CustomValidationRule[];
  existingState?: Partial<DatasetInspection>;
  maxProblematicRows?: number;
}): DatasetInspection {
  const {
    id = crypto.randomUUID(),
    fileName,
    fileType,
    fileSizeBytes,
    originalStoredName,
    originalSha256,
    columns,
    rows,
    customRules = params.existingState?.customRules ?? [],
    existingState,
    maxProblematicRows = 400,
  } = params;

  const rowCount = rows.length;
  const columnCount = columns.length;
  const totalCells = Math.max(1, rowCount * columnCount);

  const cellIssuesByRow = new Map<number, CellIssue[]>();
  const seenIssueKeys = new Set<string>();
  const addIssue = (issue: CellIssue) => {
    const key = `${issue.rowIndex}\u0001${issue.column}\u0001${issue.category}`;
    if (seenIssueKeys.has(key)) return;
    seenIssueKeys.add(key);
    const list = cellIssuesByRow.get(issue.rowIndex) ?? [];
    list.push(issue);
    cellIssuesByRow.set(issue.rowIndex, list);
  };

  const colProfiles: ColumnProfile[] = [];
  const inferredTypes = new Map<string, InferredColumnType>();

  for (let cIdx = 0; cIdx < columns.length; cIdx++) {
    const col = columns[cIdx];
    const nonNull: string[] = [];
    for (let r = 0; r < rowCount; r++) {
      const val = rows[r][col] ?? '';
      if (!isMissingValue(val)) nonNull.push(val);
    }
    inferredTypes.set(col, inferColumnType(col, nonNull));
  }

  // Exact row duplicates (grouped so users can review original vs duplicate)
  const signatureIndices = new Map<string, number[]>();
  for (let r = 0; r < rowCount; r++) {
    const signature = columns.map((c) => (rows[r][c] ?? '').trim()).join('\u0001');
    const list = signatureIndices.get(signature) ?? [];
    list.push(r);
    signatureIndices.set(signature, list);
  }

  let duplicateRowCount = 0;
  const duplicateRowIndices = new Set<number>();
  const duplicateGroups: DuplicateGroup[] = [];
  const groupedPairKeys = new Set<string>();

  for (const indices of signatureIndices.values()) {
    if (indices.length <= 1) continue;
    const firstIdx = indices[0];
    const groupId = `dup_exact_${firstIdx}`;
    duplicateGroups.push({
      groupId,
      matchType: 'exact',
      matchReason: `Exact duplicate across all ${columns.length} columns (Rows ${indices
        .map((i) => `#${i + 1}`)
        .join(', ')})`,
      matchingColumns: [...columns],
      differingColumns: [],
      rows: indices.map((idx) => ({
        rowIndex: idx,
        rowData: { ...rows[idx] },
      })),
    });

    for (let i = 0; i < indices.length; i++) {
      for (let j = i + 1; j < indices.length; j++) {
        groupedPairKeys.add(`${indices[i]}:${indices[j]}`);
      }
    }

    for (const r of indices.slice(1)) {
      duplicateRowCount++;
      duplicateRowIndices.add(r);
      addIssue({
        rowIndex: r,
        column: columns[0],
        category: 'duplicate',
        severity: 'high',
        value: rows[r][columns[0]] ?? '',
        reason: `Exact duplicate of row #${firstIdx + 1}`,
        algorithm: 'Full-Row Normalized Signature Hash',
        expected: 'Unique record across all columns',
        suggestedFix: 'Click Review Duplicate to inspect both records and choose which to keep.',
        duplicateGroupId: groupId,
        originalRowIndex: firstIdx,
      });
    }
  }

  const numericColumnNames: string[] = [];
  const numericColumnStats = new Map<
    string,
    { median: number; scale: number; q1: number; q3: number; iqr: number; mad: number }
  >();

  // Per-column deep analysis
  for (let cIdx = 0; cIdx < columns.length; cIdx++) {
    const col = columns[cIdx];
    const inferredType = inferredTypes.get(col) ?? 'text';
    const lowerCol = col.toLowerCase();

    let missingCount = 0;
    let duplicateKeyCount = 0;
    let outlierCount = 0;
    let inconsistentCount = 0;
    let invalidCount = 0;
    let suspiciousCount = 0;
    const notes: string[] = [];

    const nonNullValues: string[] = [];
    const valueFreq = new Map<string, number>();

    for (let r = 0; r < rowCount; r++) {
      const raw = rows[r][col] ?? '';
      if (isMissingValue(raw)) {
        missingCount++;
        addIssue({
          rowIndex: r,
          column: col,
          category: 'missing',
          severity: 'medium',
          value: raw || '(empty)',
          reason:
            raw.trim() === ''
              ? 'Missing value (empty cell)'
              : `Missing sentinel token "${raw.trim()}"`,
          algorithm: 'Missingness & Sentinel Token Scanner',
          expected: `Non-empty ${inferredType} value`,
          suggestedFix:
            inferredType === 'numeric'
              ? 'Impute with column median or drop incomplete row.'
              : 'Impute with column mode or drop incomplete row.',
        });
      } else {
        nonNullValues.push(raw);
        const normKey = raw.trim();
        valueFreq.set(normKey, (valueFreq.get(normKey) ?? 0) + 1);
      }
    }

    const nonNullCount = nonNullValues.length;
    const uniqueCount = new Set(nonNullValues.map((v) => v.trim())).size;
    const topValuesList = [...valueFreq.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([value, count]) => ({ value, count }));
    const missingSuggestion = canSuggestMissingValue(
      col,
      inferredType,
      topValuesList,
      nonNullCount
    );
    const expectedLabel = getExpectedConstraintLabel(col, inferredType, customRules);

    for (let r = 0; r < rowCount; r++) {
      const raw = rows[r][col] ?? '';
      if (isMissingValue(raw)) {
        const list = cellIssuesByRow.get(r);
        const target = list?.find((i) => i.column === col && i.category === 'missing');
        if (target) {
          target.expected = expectedLabel;
          target.suggestedFix = missingSuggestion.value
            ? `Suggested value "${missingSuggestion.value}" (${missingSuggestion.note})`
            : missingSuggestion.note;
        }
      }
    }

    const isEntityKeyColumn =
      (inferredType === 'identifier' && uniqueCount / Math.max(1, nonNullCount) >= 0.55) ||
      (inferredType === 'email' && uniqueCount / Math.max(1, nonNullCount) >= 0.7) ||
      (/^(student_name|full_name|name)$/i.test(lowerCol) &&
        uniqueCount / Math.max(1, nonNullCount) >= 0.7 &&
        nonNullCount >= 3);

    if (isEntityKeyColumn) {
      const keyGroups = new Map<string, number[]>();
      for (let r = 0; r < rowCount; r++) {
        const raw = (rows[r][col] ?? '').trim();
        if (isMissingValue(raw)) continue;
        const normKey = raw.toLowerCase();
        const arr = keyGroups.get(normKey) ?? [];
        arr.push(r);
        keyGroups.set(normKey, arr);
      }

      for (const indices of keyGroups.values()) {
        if (indices.length <= 1) continue;
        const first = indices[0];
        const nonExactIndices = indices.filter((idx) => idx === first || !duplicateRowIndices.has(idx));
        if (nonExactIndices.length <= 1) continue;

        const matchingColumns = columns.filter((c) => {
          const base = (rows[nonExactIndices[0]][c] ?? '').trim();
          return nonExactIndices.every((idx) => (rows[idx][c] ?? '').trim() === base);
        });
        const differingColumns = columns.filter((c) => !matchingColumns.includes(c));
        if (differingColumns.length === 0) continue;

        // Avoid creating a second key_conflict group if every pair was already grouped
        let hasNewPair = false;
        for (let i = 0; i < nonExactIndices.length; i++) {
          for (let j = i + 1; j < nonExactIndices.length; j++) {
            const pairKey = `${Math.min(nonExactIndices[i], nonExactIndices[j])}:${Math.max(
              nonExactIndices[i],
              nonExactIndices[j]
            )}`;
            if (!groupedPairKeys.has(pairKey)) {
              hasNewPair = true;
              groupedPairKeys.add(pairKey);
            }
          }
        }
        if (!hasNewPair) continue;

        const groupId = `dup_key_${col.replace(/[^a-zA-Z0-9_-]/g, '_')}_${first}`;
        duplicateGroups.push({
          groupId,
          matchType: 'key_conflict',
          matchReason: `Matching ${col} "${(rows[first][col] ?? '').trim()}" with differing values in ${differingColumns.join(', ')}`,
          matchingColumns,
          differingColumns,
          rows: nonExactIndices.map((idx) => ({
            rowIndex: idx,
            rowData: { ...rows[idx] },
          })),
        });

        for (const r of nonExactIndices.slice(1)) {
          duplicateKeyCount++;
          addIssue({
            rowIndex: r,
            column: col,
            category: 'duplicate',
            severity: 'high',
            value: (rows[r][col] ?? '').trim(),
            reason: `Duplicate ${col} "${(rows[r][col] ?? '').trim()}" matching row #${first + 1} (differs in ${differingColumns.join(', ')})`,
            algorithm: 'Primary Key & Entity Conflict Inspector',
            expected: `Distinct ${col} per record`,
            suggestedFix:
              'Click Review Duplicate to compare differing fields and choose which record to keep.',
            duplicateGroupId: groupId,
            originalRowIndex: first,
          });
        }
      }
    }

    let colStats: ColumnProfile['stats'] = {
      topValues: [...valueFreq.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5)
        .map(([value, count]) => ({ value, count })),
    };

    if (inferredType === 'numeric') {
      const validNums: number[] = [];
      const rowNumMap = new Map<number, number>();

      for (let r = 0; r < rowCount; r++) {
        const raw = rows[r][col] ?? '';
        if (isMissingValue(raw)) continue;
        const num = parseStrictNumber(raw);
        if (num === null) {
          inconsistentCount++;
          addIssue({
            rowIndex: r,
            column: col,
            category: 'inconsistent',
            severity: 'high',
            value: raw,
            reason: `Non-numeric text "${raw}" inside numeric column "${col}"`,
            algorithm: 'Schema Type Inference Check',
            expected: 'Numeric value',
            suggestedFix: 'Coerce unparseable text to column median or null.',
          });
        } else {
          rowNumMap.set(r, num);
          if (SENTINEL_NUMBERS.has(num)) {
            suspiciousCount++;
            addIssue({
              rowIndex: r,
              column: col,
              category: 'suspicious',
              severity: 'high',
              value: String(num),
              reason: `Suspicious sentinel placeholder value (${num})`,
              algorithm: 'Sentinel Placeholder Pattern Matcher',
              expected: 'True measurement (not legacy placeholder like -999 / 9999)',
              suggestedFix: 'Replace sentinel code with column median or null.',
            });
          } else {
            validNums.push(num);
          }
        }
      }

      if (validNums.length > 0) {
        const sorted = [...validNums].sort((a, b) => a - b);
        const min = sorted[0];
        const max = sorted[sorted.length - 1];
        const mean = validNums.reduce((s, v) => s + v, 0) / validNums.length;
        const median = medianOf(sorted);
        const q1 = quantileOf(sorted, 0.25);
        const q3 = quantileOf(sorted, 0.75);
        const iqr = q3 - q1;
        const variance =
          validNums.reduce((s, v) => s + (v - mean) ** 2, 0) / Math.max(1, validNums.length - 1);
        const stdDev = Math.sqrt(variance);
        const absDevs = validNums.map((v) => Math.abs(v - median)).sort((a, b) => a - b);
        const mad = medianOf(absDevs);

        const lowerFence = iqr > 0 ? q1 - 1.5 * iqr : median - 3 * Math.max(stdDev, 1e-6);
        const upperFence = iqr > 0 ? q3 + 1.5 * iqr : median + 3 * Math.max(stdDev, 1e-6);

        numericColumnNames.push(col);
        numericColumnStats.set(col, {
          median,
          scale: mad > 1e-6 ? mad * 1.4826 : Math.max(stdDev, 1),
          q1,
          q3,
          iqr,
          mad,
        });

        colStats = {
          ...colStats,
          min,
          max,
          mean: Number(mean.toFixed(4)),
          median: Number(median.toFixed(4)),
          stdDev: Number(stdDev.toFixed(4)),
          q1: Number(q1.toFixed(4)),
          q3: Number(q3.toFixed(4)),
          iqr: Number(iqr.toFixed(4)),
          mad: Number(mad.toFixed(4)),
          histogram: buildHistogram(validNums, lowerFence, upperFence),
        };

        const forbidsNegative =
          /(?:^|[^a-z0-9])(age|price|cost|amount|revenue|salary|wage|qty|quantity|count|stock|weight|height|distance|duration|bp|systolic|diastolic|heart_rate|bpm|glucose|rpm|discount|pct|percent|humidity|score|marks|mark|exam_marks|student_marks|quiz_marks)(?:$|[^a-z0-9])/i.test(
            lowerCol
          );
        const isAge = /(?:^|[^a-z0-9])(age|years_old)(?:$|[^a-z0-9])/i.test(lowerCol);
        const isPct = /(?:^|[^a-z0-9])(pct|percent|percentage|humidity_pct|discount_pct)(?:$|[^a-z0-9])/i.test(
          lowerCol
        );
        const isMarks =
          /(?:^|[^a-z0-9])(marks|mark|exam_marks|student_marks|quiz_marks)(?:$|[^a-z0-9])/i.test(
            lowerCol
          );
        const isHeartRate = /(?:^|[^a-z0-9])(heart_rate|bpm)(?:$|[^a-z0-9])/i.test(lowerCol);
        const isBP = /(?:^|[^a-z0-9])(systolic_bp|diastolic_bp)(?:$|[^a-z0-9])/i.test(lowerCol);

        for (const [r, num] of rowNumMap.entries()) {
          if (SENTINEL_NUMBERS.has(num)) continue;

          let markedInvalid = false;
          if (isAge && (num < 0 || num > 120)) {
            markedInvalid = true;
            invalidCount++;
            addIssue({
              rowIndex: r,
              column: col,
              category: 'invalid',
              severity: 'critical',
              value: String(num),
              reason: `Impossible age value (${num}); expected 0–120`,
              algorithm: 'Semantic Domain Validator (Age)',
              expected: '0 <= age <= 120',
              suggestedFix: 'Edit value to a verified age between 0 and 120.',
            });
          } else if (isMarks && median <= 150 && (num < 0 || num > 100)) {
            markedInvalid = true;
            invalidCount++;
            addIssue({
              rowIndex: r,
              column: col,
              category: 'invalid',
              severity: 'critical',
              value: String(num),
              reason: `Marks out of valid 0–100 range (${num})`,
              algorithm: 'Semantic Domain Validator (Marks)',
              expected: '0 <= marks <= 100',
              suggestedFix: 'Edit value to verified marks between 0 and 100.',
            });
          } else if (isPct && (num < 0 || num > 100)) {
            markedInvalid = true;
            invalidCount++;
            addIssue({
              rowIndex: r,
              column: col,
              category: 'invalid',
              severity: 'high',
              value: String(num),
              reason: `Percentage out of valid 0–100 range (${num})`,
              algorithm: 'Semantic Domain Validator (Percentage)',
              expected: '0 <= percentage <= 100',
              suggestedFix: 'Quarantine invalid row or replace with column median.',
            });
          } else if (isHeartRate && (num < 20 || num > 240)) {
            markedInvalid = true;
            invalidCount++;
            addIssue({
              rowIndex: r,
              column: col,
              category: 'invalid',
              severity: 'critical',
              value: String(num),
              reason: `Physiologically invalid heart rate (${num} bpm)`,
              algorithm: 'Clinical Vitals Bounds Validator',
              expected: '20 <= heart_rate <= 240 bpm',
              suggestedFix: 'Remove corrupted vital record or impute median.',
            });
          } else if (isBP && (num < 40 || num > 260)) {
            markedInvalid = true;
            invalidCount++;
            addIssue({
              rowIndex: r,
              column: col,
              category: 'invalid',
              severity: 'critical',
              value: String(num),
              reason: `Physiologically invalid blood pressure (${num})`,
              algorithm: 'Clinical Vitals Bounds Validator',
              expected: '40 <= blood_pressure <= 260 mmHg',
              suggestedFix: 'Remove corrupted vital record or impute median.',
            });
          } else if (forbidsNegative && num < 0) {
            markedInvalid = true;
            invalidCount++;
            addIssue({
              rowIndex: r,
              column: col,
              category: 'invalid',
              severity: 'high',
              value: String(num),
              reason: `Negative value (${num}) in non-negative field "${col}"`,
              algorithm: 'Non-Negativity Domain Constraint',
              expected: `${col} >= 0`,
              suggestedFix: 'Drop invalid row or replace negative entry with column median.',
            });
          }

          if (!markedInvalid && validNums.length >= 5) {
            const modZ = mad > 1e-6 ? Math.abs((0.6745 * (num - median)) / mad) : 0;
            const iqrOutlier = iqr > 0 && (num < lowerFence || num > upperFence);
            const extremeZ = stdDev > 1e-6 && Math.abs((num - mean) / stdDev) > 3.2;
            const isDiscreteSmallSpread =
              mad === 0 &&
              iqr === 0 &&
              uniqueCount <= 4 &&
              Math.abs(max - min) <= 4;

            const isStandardOutlier =
              validNums.length >= 8 &&
              !isDiscreteSmallSpread &&
              ((iqrOutlier && (modZ > 2.5 || num < q1 - 2.0 * iqr || num > q3 + 2.0 * iqr)) ||
                modZ > 3.8 ||
                extremeZ);

            const isSmallSampleExtremeOutlier =
              validNums.length >= 5 &&
              validNums.length < 8 &&
              !isDiscreteSmallSpread &&
              ((iqr > 0 && (num < q1 - 2.5 * iqr || num > q3 + 2.5 * iqr)) ||
                (mad > 1e-6 && modZ > 4.5));

            if (isStandardOutlier || isSmallSampleExtremeOutlier) {
              outlierCount++;
              addIssue({
                rowIndex: r,
                column: col,
                category: 'outlier',
                severity: modZ > 5 || extremeZ ? 'high' : 'medium',
                value: String(num),
                reason: `Statistical outlier (${num}; Modified Z=${modZ.toFixed(2)}, outside IQR fence [${lowerFence.toFixed(1)}, ${upperFence.toFixed(1)}])`,
                algorithm: 'Tukey 1.5x IQR & Modified Z-Score (MAD)',
                expected: `[${lowerFence.toFixed(2)}, ${upperFence.toFixed(2)}] (Median ${median.toFixed(2)})`,
                suggestedFix: 'Winsorize value to IQR boundary fence or review/remove extreme spike.',
              });
            }
          }
        }

        if (uniqueCount >= 12 && rowCount >= 25) {
          let runStart = 0;
          for (let r = 1; r <= rowCount; r++) {
            const prevVal = rowNumMap.get(r - 1);
            const curVal = r < rowCount ? rowNumMap.get(r) : undefined;
            if (curVal !== undefined && prevVal !== undefined && curVal === prevVal) {
              continue;
            }
            const runLen = r - runStart;
            if (runLen >= 6 && prevVal !== undefined && !SENTINEL_NUMBERS.has(prevVal)) {
              for (let k = runStart; k < r; k++) {
                suspiciousCount++;
                addIssue({
                  rowIndex: k,
                  column: col,
                  category: 'suspicious',
                  severity: 'medium',
                  value: String(prevVal),
                  reason: `Frozen consecutive run (${runLen} identical readings of ${prevVal}, rows #${runStart + 1}–#${r})`,
                  algorithm: 'Sequential Stuck-Run Anomaly Detector',
                  expected: 'Natural continuous variation (< 6 identical consecutive readings)',
                  suggestedFix: 'Audit sensor/source feed during frozen window or interpolate.',
                });
              }
              notes.push(`Detected frozen sensor/value run of ${runLen} consecutive identical entries.`);
            }
            runStart = r;
          }
        }
      }
    }

    if (inferredType === 'categorical' || inferredType === 'text') {
      const canonicalGroups = new Map<string, Map<string, number>>();
      for (const raw of nonNullValues) {
        const key = raw.trim().toLowerCase().replace(/\s+/g, ' ');
        const variants = canonicalGroups.get(key) ?? new Map<string, number>();
        variants.set(raw, (variants.get(raw) ?? 0) + 1);
        canonicalGroups.set(key, variants);
      }

      const dominantVariantMap = new Map<string, string>();
      for (const [norm, variants] of canonicalGroups.entries()) {
        if (variants.size > 1) {
          const sorted = [...variants.entries()].sort((a, b) => {
            const aTrimBonus = a[0] === a[0].trim() ? 1000 : 0;
            const bTrimBonus = b[0] === b[0].trim() ? 1000 : 0;
            return b[1] + bTrimBonus - (a[1] + aTrimBonus);
          });
          dominantVariantMap.set(norm, sorted[0][0].trim());
        }
      }

      if (dominantVariantMap.size > 0) {
        notes.push(
          `Casing or whitespace variants found across ${dominantVariantMap.size} category label(s).`
        );
        for (let r = 0; r < rowCount; r++) {
          const raw = rows[r][col] ?? '';
          if (isMissingValue(raw)) continue;
          const norm = raw.trim().toLowerCase().replace(/\s+/g, ' ');
          const preferred = dominantVariantMap.get(norm);
          if (preferred && raw !== preferred) {
            inconsistentCount++;
            addIssue({
              rowIndex: r,
              column: col,
              category: 'inconsistent',
              severity: 'low',
              value: raw,
              reason: `Formatting/casing inconsistency ("${raw}" vs canonical "${preferred}")`,
              algorithm: 'Canonical String & Whitespace Normalizer',
              expected: `Canonical label "${preferred}"`,
              suggestedFix: `Trim whitespace and standardize to "${preferred}".`,
            });
          }
        }
      }
    }

    if (inferredType === 'email') {
      for (let r = 0; r < rowCount; r++) {
        const raw = (rows[r][col] ?? '').trim();
        if (isMissingValue(raw)) continue;
        if (!EMAIL_RE.test(raw)) {
          invalidCount++;
          addIssue({
            rowIndex: r,
            column: col,
            category: 'invalid',
            severity: 'high',
            value: raw,
            reason: `Malformed email address "${raw}"`,
            algorithm: 'RFC-Style Email Syntax Validator',
            expected: 'Valid email (local@domain.tld)',
            suggestedFix: 'Quarantine invalid record or request corrected contact email.',
          });
        }
      }
    }

    if (inferredType === 'url') {
      for (let r = 0; r < rowCount; r++) {
        const raw = (rows[r][col] ?? '').trim();
        if (isMissingValue(raw)) continue;
        if (!URL_RE.test(raw)) {
          invalidCount++;
          addIssue({
            rowIndex: r,
            column: col,
            category: 'invalid',
            severity: 'medium',
            value: raw,
            reason: `Invalid URL format "${raw}"`,
            algorithm: 'URL Structure Validator',
            expected: 'Valid HTTP/HTTPS or domain URL',
            suggestedFix: 'Correct URL scheme or remove invalid record.',
          });
        }
      }
    }

    if (inferredType === 'date') {
      const fmtCounts = { iso: 0, us: 0, eu: 0, slash_ymd: 0, text_date: 0 };
      for (const raw of nonNullValues) {
        const f = detectDateFormat(raw);
        if (f) fmtCounts[f]++;
      }
      const dominantFmt = (Object.entries(fmtCounts).sort((a, b) => b[1] - a[1])[0]?.[0] ??
        'iso') as 'iso' | 'us' | 'eu' | 'slash_ymd' | 'text_date';

      for (let r = 0; r < rowCount; r++) {
        const raw = (rows[r][col] ?? '').trim();
        if (isMissingValue(raw)) continue;
        const check = validateCalendarDate(raw);
        if (!check.valid) {
          invalidCount++;
          addIssue({
            rowIndex: r,
            column: col,
            category: 'invalid',
            severity: 'high',
            value: raw,
            reason: `Invalid calendar date "${raw}"`,
            algorithm: 'Calendar Date & Leap-Year Validator',
            expected: 'Valid calendar date (YYYY-MM-DD)',
            suggestedFix: 'Drop record with impossible calendar date or correct manually.',
          });
          continue;
        }
        const fmt = detectDateFormat(raw);
        if (fmt && fmt !== dominantFmt) {
          inconsistentCount++;
          addIssue({
            rowIndex: r,
            column: col,
            category: 'inconsistent',
            severity: 'low',
            value: raw,
            reason: `Mixed date format (${fmt.toUpperCase()} instead of dominant ${dominantFmt.toUpperCase()})`,
            algorithm: 'Temporal Format Homogeneity Check',
            expected: `ISO-8601 (${check.iso ?? 'YYYY-MM-DD'})`,
            suggestedFix: `Convert "${raw}" to standardized ISO-8601 "${check.iso ?? 'YYYY-MM-DD'}".`,
          });
        }
      }
    }

    if (inferredType === 'boolean') {
      const styleCounts = { yesno: 0, truefalse: 0, binary: 0 };
      for (const raw of nonNullValues) {
        const st = booleanStyle(raw);
        if (st) styleCounts[st]++;
      }
      const dominantStyle = Object.entries(styleCounts).sort((a, b) => b[1] - a[1])[0]?.[0];
      for (let r = 0; r < rowCount; r++) {
        const raw = (rows[r][col] ?? '').trim();
        if (isMissingValue(raw)) continue;
        if (normalizeBooleanToken(raw) === null) {
          invalidCount++;
          addIssue({
            rowIndex: r,
            column: col,
            category: 'invalid',
            severity: 'medium',
            value: raw,
            reason: `Unrecognized boolean token "${raw}"`,
            algorithm: 'Boolean Token Validator',
            expected: 'true/false, Yes/No, or 1/0',
            suggestedFix: 'Remove or map unrecognized token to true/false.',
          });
        } else {
          const st = booleanStyle(raw);
          if (st && dominantStyle && st !== dominantStyle) {
            inconsistentCount++;
            addIssue({
              rowIndex: r,
              column: col,
              category: 'inconsistent',
              severity: 'low',
              value: raw,
              reason: `Mixed boolean style ("${raw}" differs from dominant ${dominantStyle})`,
              algorithm: 'Boolean Style Consistency Check',
              expected: `Consistent ${dominantStyle} or normalized true/false`,
              suggestedFix: `Normalize all boolean values in "${col}" to true / false.`,
            });
          }
        }
      }
    }

    if (uniqueCount === 1 && nonNullCount >= 10) {
      notes.push(
        `Zero-variance constant column (all ${nonNullCount} non-null values equal "${nonNullValues[0]}").`
      );
      if (inferredType === 'numeric' && nonNullCount >= 25) {
        suspiciousCount += Math.min(nonNullCount, Math.max(1, Math.round(nonNullCount * 0.1)));
        addIssue({
          rowIndex: 0,
          column: col,
          category: 'suspicious',
          severity: 'low',
          value: nonNullValues[0],
          reason: `Zero-variance constant numeric column ("${col}" stuck at "${nonNullValues[0]}" for ${nonNullCount} rows)`,
          algorithm: 'Zero-Variance Feature Detector',
          expected: 'Distinct values > 1',
          suggestedFix: `Verify stuck numeric stream or drop redundant constant column "${col}".`,
        });
      }
    }

    colProfiles.push({
      name: col,
      index: cIdx,
      inferredType,
      totalCount: rowCount,
      nonNullCount,
      missingCount,
      missingPct: Number(((missingCount / Math.max(1, rowCount)) * 100).toFixed(1)),
      uniqueCount,
      duplicateKeyCount,
      outlierCount,
      inconsistentCount,
      invalidCount,
      suspiciousCount,
      qualityScore: 100, // Computed after custom rules & multivariate pass
      stats: colStats,
      notes,
    });
  }

  // Multivariate Isolation Forest anomaly detection with per-feature attribution
  if (numericColumnNames.length >= 2 && rowCount >= 20) {
    const vectors: number[][] = [];
    const rowHasAllNumerics: boolean[] = [];

    for (let r = 0; r < rowCount; r++) {
      const vec: number[] = [];
      let complete = true;
      for (const col of numericColumnNames) {
        const stats = numericColumnStats.get(col)!;
        const num = parseStrictNumber(rows[r][col] ?? '');
        if (num === null || SENTINEL_NUMBERS.has(num)) {
          vec.push(0);
          complete = false;
        } else {
          vec.push((num - stats.median) / stats.scale);
        }
      }
      vectors.push(vec);
      rowHasAllNumerics.push(complete);
    }

    const isoScores = computeMultivariateIsolationScores(vectors);
    for (let r = 0; r < rowCount; r++) {
      if (!rowHasAllNumerics[r]) continue;
      if (isoScores[r] > 0.72) {
        const existing = cellIssuesByRow.get(r) ?? [];
        const alreadyOutlier = existing.some(
          (i) => i.category === 'outlier' || i.category === 'invalid'
        );
        if (!alreadyOutlier) {
          // Identify top contributing numeric feature by absolute standardized z-deviation
          const contribs = numericColumnNames
            .map((colName, i) => ({
              colName,
              absZ: Math.abs(vectors[r][i]),
              val: rows[r][colName] ?? '',
              med: numericColumnStats.get(colName)!.median,
            }))
            .sort((a, b) => b.absZ - a.absZ);
          const jointDist = Math.hypot(...vectors[r]);
          const topFeat = contribs[0];
          if (topFeat.absZ < 2.2 && jointDist < 3.0) continue;

          const driverSummary = contribs
            .slice(0, 2)
            .map((c) => `${c.colName}=${c.val} (${c.absZ.toFixed(1)}σ)`)
            .join(', ');

          addIssue({
            rowIndex: r,
            column: topFeat.colName,
            category: 'outlier',
            severity: 'high',
            value: topFeat.val,
            reason: `Multivariate Isolation Forest anomaly (score ${(isoScores[r] * 100).toFixed(0)}%) driven by ${driverSummary}`,
            algorithm: 'Multivariate Isolation Forest (32 trees)',
            expected: `Joint feature baseline (e.g. ${topFeat.colName} median ${topFeat.med.toFixed(2)})`,
            suggestedFix: 'Inspect cross-feature correlation or winsorize extreme feature values.',
          });
          const profile = colProfiles.find((p) => p.name === topFeat.colName);
          if (profile) profile.outlierCount++;
        }
      }
    }
  }

  // Evaluate User-Defined Custom Data Validation Rules
  const profileByName = new Map(colProfiles.map((p) => [p.name, p]));
  for (const rule of customRules) {
    if (!columns.includes(rule.column)) continue;
    const colProf = profileByName.get(rule.column);

    if (rule.ruleType === 'unique') {
      const seen = new Map<string, number>();
      for (let r = 0; r < rowCount; r++) {
        const raw = (rows[r][rule.column] ?? '').trim();
        if (isMissingValue(raw)) continue;
        const first = seen.get(raw);
        if (first !== undefined) {
          if (colProf) colProf.invalidCount++;
          addIssue({
            rowIndex: r,
            column: rule.column,
            category: 'invalid',
            severity: rule.severity,
            value: raw,
            reason: `Custom Rule "${rule.name}": duplicate value "${raw}" (first seen row #${first + 1})`,
            algorithm: `Custom Rule (${rule.name})`,
            expected: 'Unique non-repeating value',
            suggestedFix: 'Deduplicate or assign distinct identifier.',
          });
        } else {
          seen.set(raw, r);
        }
      }
      continue;
    }

    let compiledRegex: RegExp | null = null;
    if (rule.ruleType === 'regex' && rule.pattern) {
      try {
        compiledRegex = new RegExp(rule.pattern);
      } catch {
        compiledRegex = null;
      }
    }

    const allowedSet =
      rule.ruleType === 'allowed_values' && rule.allowedValues
        ? new Set(rule.allowedValues.map((v) => v.trim()))
        : null;

    for (let r = 0; r < rowCount; r++) {
      const raw = (rows[r][rule.column] ?? '').trim();

      if (rule.ruleType === 'not_null') {
        if (isMissingValue(raw)) {
          if (colProf) colProf.invalidCount++;
          addIssue({
            rowIndex: r,
            column: rule.column,
            category: 'invalid',
            severity: rule.severity,
            value: raw || '(empty)',
            reason: `Custom Rule "${rule.name}": required field "${rule.column}" cannot be null`,
            algorithm: `Custom Rule (${rule.name})`,
            expected: 'Non-empty required value',
            suggestedFix: 'Populate missing required value or remove incomplete record.',
          });
        }
        continue;
      }

      if (isMissingValue(raw)) continue;

      if (rule.ruleType === 'range') {
        const num = parseStrictNumber(raw);
        const minOk = rule.min === undefined || (num !== null && num >= rule.min);
        const maxOk = rule.max === undefined || (num !== null && num <= rule.max);
        if (num === null || !minOk || !maxOk) {
          if (colProf) colProf.invalidCount++;
          const rangeText = `[${rule.min ?? '-∞'}, ${rule.max ?? '+∞'}]`;
          addIssue({
            rowIndex: r,
            column: rule.column,
            category: 'invalid',
            severity: rule.severity,
            value: raw,
            reason: `Custom Rule "${rule.name}": value "${raw}" violates numeric range ${rangeText}`,
            algorithm: `Custom Rule (${rule.name})`,
            expected: `Numeric value in ${rangeText}`,
            suggestedFix: 'Remove out-of-range record or replace with valid median.',
          });
        }
      } else if (rule.ruleType === 'regex' && compiledRegex) {
        if (!compiledRegex.test(raw)) {
          if (colProf) colProf.invalidCount++;
          addIssue({
            rowIndex: r,
            column: rule.column,
            category: 'invalid',
            severity: rule.severity,
            value: raw,
            reason: `Custom Rule "${rule.name}": "${raw}" does not match pattern /${rule.pattern}/`,
            algorithm: `Custom Rule (${rule.name})`,
            expected: `Match regex /${rule.pattern}/`,
            suggestedFix: 'Fix formatting or remove non-conforming row.',
          });
        }
      } else if (rule.ruleType === 'allowed_values' && allowedSet) {
        if (!allowedSet.has(raw)) {
          if (colProf) colProf.invalidCount++;
          addIssue({
            rowIndex: r,
            column: rule.column,
            category: 'invalid',
            severity: rule.severity,
            value: raw,
            reason: `Custom Rule "${rule.name}": "${raw}" is not in allowed set [${rule.allowedValues?.join(', ')}]`,
            algorithm: `Custom Rule (${rule.name})`,
            expected: `One of [${rule.allowedValues?.join(', ')}]`,
            suggestedFix: 'Map to an allowed category or remove invalid record.',
          });
        }
      }
    }
  }

  // Finalize column quality scores now that multivariate & custom rules are recorded
  for (const colProf of colProfiles) {
    const totalColDefects =
      colProf.missingCount +
      colProf.duplicateKeyCount +
      colProf.outlierCount +
      colProf.inconsistentCount +
      colProf.invalidCount +
      colProf.suspiciousCount;
    const defectRatio = totalColDefects / Math.max(1, rowCount);
    colProf.qualityScore = Math.max(
      0,
      Math.min(100, Math.round((1 - Math.min(1, defectRatio * 1.45)) * 100))
    );
  }

  // Aggregate issue counts & build ProblematicRows list
  const issueCounts: IssueSummaryCounts = {
    missing: 0,
    duplicate: 0,
    outlier: 0,
    inconsistent: 0,
    invalid: 0,
    suspicious: 0,
    total: 0,
  };

  const problematicRows: ProblematicRow[] = [];

  for (const [rowIndex, issues] of cellIssuesByRow.entries()) {
    let highest: IssueSeverity = 'low';
    const catSet = new Set<IssueCategory>();
    let weightSum = 0;
    for (const iss of issues) {
      issueCounts[iss.category]++;
      issueCounts.total++;
      catSet.add(iss.category);
      highest = higherSeverity(highest, iss.severity);
      weightSum += SEVERITY_RANK[iss.severity];
    }
    problematicRows.push({
      rowIndex,
      rowData: rows[rowIndex],
      issues,
      categories: [...catSet],
      highestSeverity: highest,
      anomalyScore: Number(Math.min(1, weightSum / 8).toFixed(2)),
    });
  }

  problematicRows.sort((a, b) => {
    const sevDiff = SEVERITY_RANK[b.highestSeverity] - SEVERITY_RANK[a.highestSeverity];
    if (sevDiff !== 0) return sevDiff;
    return b.issues.length - a.issues.length;
  });

  // Build Row-Segment × Column Heatmap Matrix (up to 8 segments)
  const segmentCount = Math.min(8, Math.max(1, Math.ceil(rowCount / Math.max(1, Math.ceil(rowCount / 8)))));
  const segSize = Math.ceil(rowCount / segmentCount);
  const heatmapSegments: HeatmapRowSegment[] = [];

  for (let s = 0; s < segmentCount; s++) {
    const startRow = s * segSize;
    const endRow = Math.min(rowCount - 1, (s + 1) * segSize - 1);
    if (startRow > endRow) break;
    const segLen = endRow - startRow + 1;
    const countsByColumn: Record<string, number> = {};
    const ratesByColumn: Record<string, number> = {};
    for (const col of columns) countsByColumn[col] = 0;

    for (let r = startRow; r <= endRow; r++) {
      const rowIss = cellIssuesByRow.get(r);
      if (!rowIss) continue;
      for (const iss of rowIss) {
        if (countsByColumn[iss.column] !== undefined) {
          countsByColumn[iss.column]++;
        }
      }
    }
    for (const col of columns) {
      ratesByColumn[col] = Number(((countsByColumn[col] / Math.max(1, segLen)) * 100).toFixed(1));
    }

    heatmapSegments.push({
      label: `Rows ${startRow + 1}–${endRow + 1}`,
      startRow,
      endRow,
      countsByColumn,
      ratesByColumn,
    });
  }

  // Transparent Reliability Score Formula
  const completenessRate = (issueCounts.missing / totalCells) * 100;
  const uniquenessRate = (issueCounts.duplicate / Math.max(1, rowCount)) * 100;
  const validityRate = (issueCounts.invalid / totalCells) * 100;
  const consistencyRate = (issueCounts.inconsistent / totalCells) * 100;
  const anomalyRate = ((issueCounts.outlier + issueCounts.suspicious) / totalCells) * 100;

  const completeness = Math.max(
    0,
    Math.min(100, Math.round((1 - (issueCounts.missing / totalCells) * 2.2) * 100))
  );
  const uniqueness = Math.max(
    0,
    Math.min(100, Math.round((1 - (issueCounts.duplicate / Math.max(1, rowCount)) * 2.5) * 100))
  );
  const validity = Math.max(
    0,
    Math.min(100, Math.round((1 - (issueCounts.invalid / totalCells) * 4.5) * 100))
  );
  const consistency = Math.max(
    0,
    Math.min(100, Math.round((1 - (issueCounts.inconsistent / totalCells) * 2.8) * 100))
  );
  const anomalyIntegrity = Math.max(
    0,
    Math.min(
      100,
      Math.round((1 - ((issueCounts.outlier + issueCounts.suspicious) / totalCells) * 3.5) * 100)
    )
  );

  const formulaBreakdown: ReliabilityFormulaItem[] = [
    {
      dimension: 'Completeness',
      weightPct: 24,
      rawMetricLabel: `${issueCounts.missing} missing / ${totalCells} cells`,
      defectRatePct: Number(completenessRate.toFixed(2)),
      penaltyMultiplier: 2.2,
      subscore: completeness,
      weightedContribution: Number((completeness * 0.24).toFixed(2)),
    },
    {
      dimension: 'Uniqueness',
      weightPct: 20,
      rawMetricLabel: `${issueCounts.duplicate} duplicate / ${rowCount} rows`,
      defectRatePct: Number(uniquenessRate.toFixed(2)),
      penaltyMultiplier: 2.5,
      subscore: uniqueness,
      weightedContribution: Number((uniqueness * 0.2).toFixed(2)),
    },
    {
      dimension: 'Validity',
      weightPct: 22,
      rawMetricLabel: `${issueCounts.invalid} invalid / ${totalCells} cells`,
      defectRatePct: Number(validityRate.toFixed(2)),
      penaltyMultiplier: 4.5,
      subscore: validity,
      weightedContribution: Number((validity * 0.22).toFixed(2)),
    },
    {
      dimension: 'Consistency',
      weightPct: 14,
      rawMetricLabel: `${issueCounts.inconsistent} inconsistent / ${totalCells} cells`,
      defectRatePct: Number(consistencyRate.toFixed(2)),
      penaltyMultiplier: 2.8,
      subscore: consistency,
      weightedContribution: Number((consistency * 0.14).toFixed(2)),
    },
    {
      dimension: 'Anomaly Integrity',
      weightPct: 20,
      rawMetricLabel: `${issueCounts.outlier + issueCounts.suspicious} anomalies / ${totalCells} cells`,
      defectRatePct: Number(anomalyRate.toFixed(2)),
      penaltyMultiplier: 3.5,
      subscore: anomalyIntegrity,
      weightedContribution: Number((anomalyIntegrity * 0.2).toFixed(2)),
    },
  ];

  const overallScore = Math.max(
    0,
    Math.min(
      100,
      Math.round(
        formulaBreakdown.reduce((acc, item) => acc + item.weightedContribution, 0)
      )
    )
  );

  const reliability: ReliabilityBreakdown = {
    overallScore,
    completeness,
    uniqueness,
    validity,
    consistency,
    anomalyIntegrity,
    grade: computeGrade(overallScore),
    formulaBreakdown,
  };

  const recommendations = generateRecommendations(
    colProfiles,
    problematicRows,
    duplicateRowCount,
    rowCount
  );

  return {
    id,
    fileName,
    fileType,
    fileSizeBytes,
    originalStoredName,
    originalSha256: originalSha256 ?? existingState?.originalSha256,
    inspectedAt: existingState?.inspectedAt ?? new Date().toISOString(),
    rowCount,
    columnCount,
    columns,
    reliability,
    issueCounts,
    columnProfiles: colProfiles,
    problematicRows: Number.isFinite(maxProblematicRows)
      ? problematicRows.slice(0, maxProblematicRows)
      : problematicRows,
    totalProblematicRows: problematicRows.length,
    duplicateGroups,
    heatmapSegments,
    customRules,
    previewRows: rows.slice(0, 100),
    recommendations,
    isCleaned: existingState?.isCleaned ?? false,
    cleanedAt: existingState?.cleanedAt,
    hasPendingReinspection: existingState?.hasPendingReinspection ?? false,
    baselineReliability: existingState?.baselineReliability,
    baselineIssueCounts: existingState?.baselineIssueCounts,
    baselineRowCount: existingState?.baselineRowCount,
    baselineProblematicRowsCount: existingState?.baselineProblematicRowsCount,
    cleaningAuditLog: existingState?.cleaningAuditLog ?? [],
    correctionHistory: existingState?.correctionHistory ?? [],
  };
}

function collectExamples(
  problematicRows: ProblematicRow[],
  column: string,
  category: IssueCategory
): string[] {
  const examples: string[] = [];
  for (const pr of problematicRows) {
    for (const iss of pr.issues) {
      if (iss.column === column && iss.category === category) {
        const label = `Row #${pr.rowIndex + 1}: "${iss.value || '(empty)'}"`;
        if (!examples.includes(label)) examples.push(label);
        if (examples.length >= 3) return examples;
      }
    }
  }
  return examples;
}

function generateRecommendations(
  colProfiles: ColumnProfile[],
  problematicRows: ProblematicRow[],
  duplicateRowCount: number,
  rowCount: number
): CleaningRecommendation[] {
  const recs: CleaningRecommendation[] = [];
  let seq = 1;

  if (duplicateRowCount > 0) {
    recs.push({
      id: `rec_${seq++}`,
      category: 'duplicate',
      severity: 'high',
      title: `Remove ${duplicateRowCount} exact duplicate record${duplicateRowCount > 1 ? 's' : ''}`,
      description: `${duplicateRowCount} rows match earlier records identically across all columns, skewing aggregate counts and biasing model weights.`,
      detailedExplanation:
        'Full-row duplicates inflate sums, distort class proportions, and cause train/test leakage in predictive workflows.',
      impact: 'Eliminates double-counting and restores row uniqueness.',
      targetColumns: ['(All Columns)'],
      affectedRowCount: duplicateRowCount,
      actionType: 'drop_duplicates',
      availableActions: [{ type: 'drop_duplicates', label: 'Drop exact duplicate rows' }],
      approved: true,
      applied: false,
      estimatedScoreGain: Math.min(
        12,
        Math.max(2, Math.round((duplicateRowCount / Math.max(1, rowCount)) * 45))
      ),
    });
  }

  for (const col of colProfiles) {
    if (col.suspiciousCount > 0 && col.notes.some((n) => n.includes('Zero-variance'))) {
      recs.push({
        id: `rec_${seq++}`,
        category: 'suspicious',
        severity: 'low',
        title: `Drop zero-variance column "${col.name}"`,
        description: `Every non-null entry in "${col.name}" holds the identical constant value, providing zero analytical or predictive signal.`,
        detailedExplanation:
          'Constant columns carry zero entropy across rows and add unnecessary schema width.',
        impact: 'Reduces dimensionality and removes redundant constant metadata.',
        targetColumns: [col.name],
        affectedRowCount: col.nonNullCount,
        actionType: 'drop_constant_column',
        availableActions: [{ type: 'drop_constant_column', label: 'Remove constant column' }],
        approved: false,
        applied: false,
        estimatedScoreGain: 2,
      });
    }

    if (
      col.inferredType === 'numeric' &&
      col.suspiciousCount > 0 &&
      !col.notes.some((n) => n.includes('Zero-variance'))
    ) {
      recs.push({
        id: `rec_${seq++}`,
        category: 'suspicious',
        severity: 'high',
        title: `Replace sentinel placeholders in "${col.name}"`,
        description: `Detected sentinel codes (e.g. -999 or 9999) or frozen runs in "${col.name}" that severely distort mean (${col.stats.mean ?? 'N/A'}) and variance.`,
        detailedExplanation:
          'Legacy systems often emit -999 or 9999 to denote sensor errors or missing fields; treating them as real measurements corrupts distributions.',
        exampleValues: collectExamples(problematicRows, col.name, 'suspicious'),
        impact: 'Prevents placeholder codes from corrupting numeric averages and model training.',
        targetColumns: [col.name],
        affectedRowCount: col.suspiciousCount,
        actionType: 'replace_sentinels_null',
        availableActions: [
          { type: 'replace_sentinels_null', label: 'Replace sentinels with median' },
        ],
        approved: true,
        applied: false,
        estimatedScoreGain: 5,
      });
    }

    if (col.inconsistentCount > 0 && col.inferredType === 'numeric') {
      recs.push({
        id: `rec_${seq++}`,
        category: 'inconsistent',
        severity: 'high',
        title: `Coerce mixed text entries in "${col.name}"`,
        description: `Found ${col.inconsistentCount} non-numeric string value(s) inside numeric column "${col.name}".`,
        detailedExplanation:
          'Mixed string tokens inside numeric fields break SQL casts, chart aggregations, and statistical routines.',
        exampleValues: collectExamples(problematicRows, col.name, 'inconsistent'),
        impact: 'Allows strict numeric parsing and statistical calculations without type errors.',
        targetColumns: [col.name],
        affectedRowCount: col.inconsistentCount,
        actionType: 'coerce_numeric_null',
        availableActions: [{ type: 'coerce_numeric_null', label: 'Coerce invalid text to median' }],
        approved: true,
        applied: false,
        estimatedScoreGain: 4,
      });
    }

    if (
      col.inconsistentCount > 0 &&
      (col.inferredType === 'categorical' || col.inferredType === 'text')
    ) {
      recs.push({
        id: `rec_${seq++}`,
        category: 'inconsistent',
        severity: 'low',
        title: `Standardize casing & whitespace in "${col.name}"`,
        description: `${col.inconsistentCount} entries in "${col.name}" use inconsistent capitalization or extra whitespace.`,
        detailedExplanation:
          'Trailing spaces and mixed casing split identical entities into separate groups in pivots and bar charts.',
        exampleValues: collectExamples(problematicRows, col.name, 'inconsistent'),
        impact: 'Merges fragmented group-by labels into clean canonical categories.',
        targetColumns: [col.name],
        affectedRowCount: col.inconsistentCount,
        actionType: 'normalize_case_trim',
        availableActions: [{ type: 'normalize_case_trim', label: 'Trim & apply canonical casing' }],
        approved: true,
        applied: false,
        estimatedScoreGain: 3,
      });
    }

    if (col.inconsistentCount > 0 && col.inferredType === 'date') {
      recs.push({
        id: `rec_${seq++}`,
        category: 'inconsistent',
        severity: 'medium',
        title: `Standardize date formats in "${col.name}" to ISO-8601`,
        description: `${col.inconsistentCount} date values in "${col.name}" diverge from the dominant date format.`,
        detailedExplanation:
          'Mixing MM/DD/YYYY, DD-MM-YYYY, and YYYY-MM-DD breaks chronological sorting and causes ambiguous month/day parsing.',
        exampleValues: collectExamples(problematicRows, col.name, 'inconsistent'),
        impact: 'Ensures reliable chronological sorting and time-series joins.',
        targetColumns: [col.name],
        affectedRowCount: col.inconsistentCount,
        actionType: 'standardize_dates',
        availableActions: [{ type: 'standardize_dates', label: 'Convert all dates to YYYY-MM-DD' }],
        approved: true,
        applied: false,
        estimatedScoreGain: 3,
      });
    }

    if (col.inconsistentCount > 0 && col.inferredType === 'boolean') {
      recs.push({
        id: `rec_${seq++}`,
        category: 'inconsistent',
        severity: 'low',
        title: `Unify boolean values in "${col.name}"`,
        description: `${col.inconsistentCount} rows mix boolean styles (e.g. Yes/No vs true/false vs 1/0) in "${col.name}".`,
        exampleValues: collectExamples(problematicRows, col.name, 'inconsistent'),
        impact: 'Guarantees consistent binary filtering across downstream tools.',
        targetColumns: [col.name],
        affectedRowCount: col.inconsistentCount,
        actionType: 'normalize_booleans',
        availableActions: [{ type: 'normalize_booleans', label: 'Normalize to true / false' }],
        approved: true,
        applied: false,
        estimatedScoreGain: 2,
      });
    }

    if (col.invalidCount > 0) {
      recs.push({
        id: `rec_${seq++}`,
        category: 'invalid',
        severity: 'critical',
        title: `Quarantine ${col.invalidCount} invalid value${col.invalidCount > 1 ? 's' : ''} in "${col.name}"`,
        description: `Detected ${col.invalidCount} domain, format, or custom rule violation(s) in "${col.name}".`,
        detailedExplanation:
          'Values violating physical bounds, email/calendar validity, or custom validation rules introduce silent downstream errors.',
        exampleValues: collectExamples(problematicRows, col.name, 'invalid'),
        impact: 'Prevents corrupted records from poisoning business KPIs.',
        targetColumns: [col.name],
        affectedRowCount: col.invalidCount,
        actionType: 'drop_invalid_rows',
        availableActions: [
          { type: 'drop_invalid_rows', label: 'Remove rows with invalid values' },
          ...(col.inferredType === 'numeric'
            ? [{ type: 'impute_median' as CleaningActionType, label: 'Replace with column median' }]
            : []),
        ],
        approved: true,
        applied: false,
        estimatedScoreGain: 6,
      });
    }

    if (col.outlierCount > 0 && col.inferredType === 'numeric') {
      recs.push({
        id: `rec_${seq++}`,
        category: 'outlier',
        severity: 'medium',
        title: `Winsorize ${col.outlierCount} statistical outlier${col.outlierCount > 1 ? 's' : ''} in "${col.name}"`,
        description: `${col.outlierCount} value(s) fall outside IQR fences [${col.stats.q1 ?? '?'}, ${col.stats.q3 ?? '?'}] or were flagged by Isolation Forest in "${col.name}".`,
        detailedExplanation:
          'Winsorizing clamps extreme tail observations to the 1.5× IQR boundary fences, reducing variance distortion without discarding valid rows.',
        exampleValues: collectExamples(problematicRows, col.name, 'outlier'),
        impact: 'Caps extreme spikes to boundary fences while preserving sample count.',
        targetColumns: [col.name],
        affectedRowCount: col.outlierCount,
        actionType: 'winsorize_outliers',
        availableActions: [
          { type: 'winsorize_outliers', label: 'Clamp to IQR boundary fences' },
          { type: 'drop_outliers', label: 'Remove outlier rows' },
        ],
        approved: false,
        applied: false,
        estimatedScoreGain: 4,
      });
    }

    if (col.missingCount > 0) {
      const isPersonalOrAssessed =
        /(?:^|[^a-z0-9])(name|student|first_name|last_name|full_name|email|phone|mobile|address|dob|birth|age|marks|mark|score|grade|gpa|id|roll|roll_no|student_id|salary|wage|diagnosis)(?:$|[^a-z0-9])/i.test(
          col.name
        );
      const defaultAction: CleaningActionType =
        col.inferredType === 'numeric'
          ? 'impute_median'
          : col.inferredType === 'categorical' || col.inferredType === 'boolean'
          ? 'impute_mode'
          : 'drop_missing_rows';
      const available: Array<{ type: CleaningActionType; label: string }> =
        col.inferredType === 'numeric'
          ? [
              { type: 'impute_median', label: `Impute with Median (${col.stats.median ?? 'auto'})` },
              { type: 'impute_mean', label: `Impute with Mean (${col.stats.mean ?? 'auto'})` },
              { type: 'drop_missing_rows', label: 'Drop rows missing this column' },
            ]
          : col.inferredType === 'categorical' || col.inferredType === 'boolean'
          ? [
              {
                type: 'impute_mode',
                label: `Impute with Mode ("${col.stats.topValues[0]?.value ?? 'top'}")`,
              },
              { type: 'drop_missing_rows', label: 'Drop rows missing this column' },
            ]
          : [{ type: 'drop_missing_rows', label: 'Drop rows missing this column' }];

      recs.push({
        id: `rec_${seq++}`,
        category: 'missing',
        severity: col.missingPct > 15 ? 'high' : 'medium',
        title: `Resolve ${col.missingCount} missing value${col.missingCount > 1 ? 's' : ''} in "${col.name}" (${col.missingPct}%)`,
        description: isPersonalOrAssessed
          ? `Column "${col.name}" has ${col.missingCount} missing cell(s). Manual entry in Problematic Rows is recommended rather than auto-inventing personal/assessed values.`
          : `Column "${col.name}" has ${col.missingCount} empty or sentinel-missing cells out of ${rowCount} rows.`,
        detailedExplanation: isPersonalOrAssessed
          ? 'Personal details, ages, marks, and identifiers should be manually verified and entered in Problematic Rows rather than fabricated via automated imputation.'
          : col.inferredType === 'numeric'
          ? 'Median imputation fills missing numeric cells while remaining robust against skewed distributions.'
          : 'Mode imputation preserves row volume using the most frequent valid category.',
        exampleValues: collectExamples(problematicRows, col.name, 'missing'),
        impact: 'Restores 100% column completeness for downstream joins and ML pipelines.',
        targetColumns: [col.name],
        affectedRowCount: col.missingCount,
        actionType: defaultAction,
        availableActions: available,
        approved: !isPersonalOrAssessed,
        applied: false,
        estimatedScoreGain: Math.min(8, Math.max(2, Math.round(col.missingPct * 0.6))),
      });
    }
  }

  return recs.sort((a, b) => SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity]);
}

export function applyCleaningOperations(params: {
  columns: string[];
  rows: Array<Record<string, string>>;
  approvedActions: Array<{
    id: string;
    title: string;
    actionType: CleaningActionType;
    targetColumns: string[];
  }>;
  inspectionBefore: DatasetInspection;
}): {
  columns: string[];
  rows: Array<Record<string, string>>;
  auditLog: CleaningAuditEntry[];
  diffs: CleaningPreviewDiff[];
} {
  let columns = [...params.columns];
  // Attach original row index tracking for accurate diff reporting
  let indexedRows = params.rows.map((r, idx) => ({ origIdx: idx, data: { ...r } }));
  const auditLog: CleaningAuditEntry[] = [];
  const diffs: CleaningPreviewDiff[] = [];
  const profileMap = new Map(params.inspectionBefore.columnProfiles.map((p) => [p.name, p]));
  const fullInspectionRef =
    params.inspectionBefore.totalProblematicRows > params.inspectionBefore.problematicRows.length
      ? inspectDataset({
          id: params.inspectionBefore.id,
          fileName: params.inspectionBefore.fileName,
          fileType: params.inspectionBefore.fileType,
          fileSizeBytes: params.inspectionBefore.fileSizeBytes,
          originalStoredName: params.inspectionBefore.originalStoredName,
          columns: params.columns,
          rows: params.rows,
          customRules: params.inspectionBefore.customRules,
          maxProblematicRows: Infinity,
        })
      : params.inspectionBefore;

  const priorityOrder: Record<CleaningActionType, number> = {
    replace_sentinels_null: 1,
    coerce_numeric_null: 2,
    drop_constant_column: 3,
    normalize_case_trim: 4,
    standardize_dates: 5,
    normalize_booleans: 6,
    drop_invalid_rows: 7,
    winsorize_outliers: 8,
    drop_outliers: 9,
    impute_median: 10,
    impute_mean: 10,
    impute_mode: 10,
    drop_missing_rows: 11,
    drop_duplicates: 12,
  };

  const sortedActions = [...params.approvedActions].sort(
    (a, b) => (priorityOrder[a.actionType] ?? 99) - (priorityOrder[b.actionType] ?? 99)
  );

  const pushDiff = (d: CleaningPreviewDiff) => {
    if (diffs.length < 180) diffs.push(d);
  };

  for (const act of sortedActions) {
    let rowsAffected = 0;
    const col = act.targetColumns[0];

    if (act.actionType === 'drop_constant_column' && col && columns.includes(col)) {
      columns = columns.filter((c) => c !== col);
      for (const r of indexedRows) delete r.data[col];
      rowsAffected = indexedRows.length;
      pushDiff({
        rowIndex: 0,
        column: col,
        beforeValue: '(Entire constant column)',
        afterValue: '(Column removed)',
        changeType: 'removed_column',
        operationTitle: act.title,
      });
    } else if (act.actionType === 'replace_sentinels_null' && col) {
      const prof = profileMap.get(col);
      const fallback = prof?.stats.median !== undefined ? String(prof.stats.median) : '';
      for (const r of indexedRows) {
        const before = r.data[col] ?? '';
        const num = parseStrictNumber(before);
        if (num !== null && SENTINEL_NUMBERS.has(num)) {
          r.data[col] = fallback;
          rowsAffected++;
          pushDiff({
            rowIndex: r.origIdx,
            column: col,
            beforeValue: before,
            afterValue: fallback || '(empty)',
            changeType: 'modified_cell',
            operationTitle: act.title,
          });
        }
      }
    } else if (act.actionType === 'coerce_numeric_null' && col) {
      const prof = profileMap.get(col);
      const fallback = prof?.stats.median !== undefined ? String(prof.stats.median) : '';
      for (const r of indexedRows) {
        const raw = r.data[col] ?? '';
        if (!isMissingValue(raw) && parseStrictNumber(raw) === null) {
          r.data[col] = fallback;
          rowsAffected++;
          pushDiff({
            rowIndex: r.origIdx,
            column: col,
            beforeValue: raw,
            afterValue: fallback || '(empty)',
            changeType: 'modified_cell',
            operationTitle: act.title,
          });
        }
      }
    } else if (act.actionType === 'normalize_case_trim' && col) {
      const canonical = new Map<string, string>();
      const counts = new Map<string, Map<string, number>>();
      for (const r of indexedRows) {
        const raw = r.data[col] ?? '';
        if (isMissingValue(raw)) continue;
        const norm = raw.trim().toLowerCase().replace(/\s+/g, ' ');
        const m = counts.get(norm) ?? new Map<string, number>();
        m.set(raw.trim(), (m.get(raw.trim()) ?? 0) + 1);
        counts.set(norm, m);
      }
      for (const [norm, m] of counts.entries()) {
        const best = [...m.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
        if (best) canonical.set(norm, best);
      }
      for (const r of indexedRows) {
        const raw = r.data[col] ?? '';
        if (isMissingValue(raw)) continue;
        const norm = raw.trim().toLowerCase().replace(/\s+/g, ' ');
        const pref = canonical.get(norm) ?? raw.trim();
        if (r.data[col] !== pref) {
          r.data[col] = pref;
          rowsAffected++;
          pushDiff({
            rowIndex: r.origIdx,
            column: col,
            beforeValue: raw,
            afterValue: pref,
            changeType: 'modified_cell',
            operationTitle: act.title,
          });
        }
      }
    } else if (act.actionType === 'standardize_dates' && col) {
      for (const r of indexedRows) {
        const raw = (r.data[col] ?? '').trim();
        if (isMissingValue(raw)) continue;
        const res = validateCalendarDate(raw);
        if (res.valid && res.iso && r.data[col] !== res.iso) {
          const before = r.data[col];
          r.data[col] = res.iso;
          rowsAffected++;
          pushDiff({
            rowIndex: r.origIdx,
            column: col,
            beforeValue: before,
            afterValue: res.iso,
            changeType: 'modified_cell',
            operationTitle: act.title,
          });
        }
      }
    } else if (act.actionType === 'normalize_booleans' && col) {
      for (const r of indexedRows) {
        const raw = (r.data[col] ?? '').trim();
        if (isMissingValue(raw)) continue;
        const b = normalizeBooleanToken(raw);
        if (b && r.data[col] !== b) {
          const before = r.data[col];
          r.data[col] = b;
          rowsAffected++;
          pushDiff({
            rowIndex: r.origIdx,
            column: col,
            beforeValue: before,
            afterValue: b,
            changeType: 'modified_cell',
            operationTitle: act.title,
          });
        }
      }
    } else if (act.actionType === 'drop_invalid_rows' && col) {
      const invalidRowIndices = new Set(
        fullInspectionRef.problematicRows
          .filter((pr) => pr.issues.some((i) => i.column === col && i.category === 'invalid'))
          .map((pr) => pr.rowIndex)
      );
      const kept: typeof indexedRows = [];
      for (const r of indexedRows) {
        if (invalidRowIndices.has(r.origIdx)) {
          rowsAffected++;
          pushDiff({
            rowIndex: r.origIdx,
            column: col,
            beforeValue: r.data[col] || '(empty)',
            afterValue: '(Row removed)',
            changeType: 'removed_row',
            operationTitle: act.title,
          });
        } else {
          kept.push(r);
        }
      }
      indexedRows = kept;
    } else if (act.actionType === 'winsorize_outliers' && col) {
      const prof = profileMap.get(col);
      if (
        prof?.stats.q1 !== undefined &&
        prof?.stats.q3 !== undefined &&
        prof?.stats.iqr !== undefined
      ) {
        const lo = prof.stats.q1 - 1.5 * prof.stats.iqr;
        const hi = prof.stats.q3 + 1.5 * prof.stats.iqr;
        for (const r of indexedRows) {
          const before = r.data[col] ?? '';
          const num = parseStrictNumber(before);
          if (num !== null && !SENTINEL_NUMBERS.has(num)) {
            if (num < lo) {
              const nextVal = Number(lo.toFixed(2)).toString();
              r.data[col] = nextVal;
              rowsAffected++;
              pushDiff({
                rowIndex: r.origIdx,
                column: col,
                beforeValue: before,
                afterValue: nextVal,
                changeType: 'modified_cell',
                operationTitle: act.title,
              });
            } else if (num > hi) {
              const nextVal = Number(hi.toFixed(2)).toString();
              r.data[col] = nextVal;
              rowsAffected++;
              pushDiff({
                rowIndex: r.origIdx,
                column: col,
                beforeValue: before,
                afterValue: nextVal,
                changeType: 'modified_cell',
                operationTitle: act.title,
              });
            }
          }
        }
      }
    } else if (act.actionType === 'drop_outliers' && col) {
      const prof = profileMap.get(col);
      if (
        prof?.stats.q1 !== undefined &&
        prof?.stats.q3 !== undefined &&
        prof?.stats.iqr !== undefined
      ) {
        const lo = prof.stats.q1 - 1.5 * prof.stats.iqr;
        const hi = prof.stats.q3 + 1.5 * prof.stats.iqr;
        const kept: typeof indexedRows = [];
        for (const r of indexedRows) {
          const num = parseStrictNumber(r.data[col] ?? '');
          if (num !== null && (num < lo || num > hi)) {
            rowsAffected++;
            pushDiff({
              rowIndex: r.origIdx,
              column: col,
              beforeValue: r.data[col] ?? '',
              afterValue: '(Row removed)',
              changeType: 'removed_row',
              operationTitle: act.title,
            });
          } else {
            kept.push(r);
          }
        }
        indexedRows = kept;
      }
    } else if (act.actionType === 'impute_median' && col) {
      const prof = profileMap.get(col);
      const fill = prof?.stats.median !== undefined ? String(prof.stats.median) : '0';
      const invalidRowIndices = new Set(
        fullInspectionRef.problematicRows
          .filter((pr) => pr.issues.some((i) => i.column === col && i.category === 'invalid'))
          .map((pr) => pr.rowIndex)
      );
      for (const r of indexedRows) {
        const raw = r.data[col] ?? '';
        const num = parseStrictNumber(raw);
        const isDomainInvalid =
          invalidRowIndices.has(r.origIdx) ||
          (num !== null &&
            num < 0 &&
            /(?:^|[^a-z0-9])(age|price|cost|amount|qty|quantity|discount|pct|percent|humidity)(?:$|[^a-z0-9])/i.test(
              col
            ));
        if (isMissingValue(raw) || isDomainInvalid) {
          r.data[col] = fill;
          rowsAffected++;
          pushDiff({
            rowIndex: r.origIdx,
            column: col,
            beforeValue: raw || '(empty)',
            afterValue: fill,
            changeType: 'modified_cell',
            operationTitle: act.title,
          });
        }
      }
    } else if (act.actionType === 'impute_mean' && col) {
      const prof = profileMap.get(col);
      const fill = prof?.stats.mean !== undefined ? String(prof.stats.mean) : '0';
      for (const r of indexedRows) {
        const raw = r.data[col] ?? '';
        if (isMissingValue(raw)) {
          r.data[col] = fill;
          rowsAffected++;
          pushDiff({
            rowIndex: r.origIdx,
            column: col,
            beforeValue: raw || '(empty)',
            afterValue: fill,
            changeType: 'modified_cell',
            operationTitle: act.title,
          });
        }
      }
    } else if (act.actionType === 'impute_mode' && col) {
      const prof = profileMap.get(col);
      const fill = prof?.stats.topValues[0]?.value?.trim() ?? 'Unknown';
      for (const r of indexedRows) {
        const raw = r.data[col] ?? '';
        if (isMissingValue(raw)) {
          r.data[col] = fill;
          rowsAffected++;
          pushDiff({
            rowIndex: r.origIdx,
            column: col,
            beforeValue: raw || '(empty)',
            afterValue: fill,
            changeType: 'modified_cell',
            operationTitle: act.title,
          });
        }
      }
    } else if (act.actionType === 'drop_missing_rows' && col) {
      const kept: typeof indexedRows = [];
      for (const r of indexedRows) {
        if (isMissingValue(r.data[col])) {
          rowsAffected++;
          pushDiff({
            rowIndex: r.origIdx,
            column: col,
            beforeValue: r.data[col] || '(empty)',
            afterValue: '(Row removed)',
            changeType: 'removed_row',
            operationTitle: act.title,
          });
        } else {
          kept.push(r);
        }
      }
      indexedRows = kept;
    } else if (act.actionType === 'drop_duplicates') {
      const seen = new Set<string>();
      const kept: typeof indexedRows = [];
      for (const r of indexedRows) {
        const sig = columns.map((c) => (r.data[c] ?? '').trim()).join('\u0001');
        if (seen.has(sig)) {
          rowsAffected++;
          pushDiff({
            rowIndex: r.origIdx,
            column: '(All Columns)',
            beforeValue: columns
              .slice(0, 3)
              .map((c) => r.data[c] ?? '')
              .join(', '),
            afterValue: '(Duplicate row removed)',
            changeType: 'removed_row',
            operationTitle: act.title,
          });
        } else {
          seen.add(sig);
          kept.push(r);
        }
      }
      indexedRows = kept;
    }

    auditLog.push({
      id: act.id,
      title: act.title,
      actionType: act.actionType,
      targetColumns: act.targetColumns,
      rowsAffected,
      timestamp: new Date().toISOString(),
    });
  }

  return {
    columns,
    rows: indexedRows.map((r) => r.data),
    auditLog,
    diffs,
  };
}

export function previewCleaningOperations(params: {
  columns: string[];
  rows: Array<Record<string, string>>;
  approvedActions: Array<{
    id: string;
    title: string;
    actionType: CleaningActionType;
    targetColumns: string[];
  }>;
  inspectionBefore: DatasetInspection;
}): CleaningPreviewResult {
  const cleaned = applyCleaningOperations(params);
  const reinspected = inspectDataset({
    id: params.inspectionBefore.id,
    fileName: params.inspectionBefore.fileName,
    fileType: params.inspectionBefore.fileType,
    fileSizeBytes: params.inspectionBefore.fileSizeBytes,
    originalStoredName: params.inspectionBefore.originalStoredName,
    originalSha256: params.inspectionBefore.originalSha256,
    columns: cleaned.columns,
    rows: cleaned.rows,
    customRules: params.inspectionBefore.customRules,
  });

  const totalCellsModified = cleaned.diffs.filter((d) => d.changeType === 'modified_cell').length;
  const totalRowsRemoved = Math.max(0, params.rows.length - cleaned.rows.length);
  const totalColumnsRemoved = Math.max(0, params.columns.length - cleaned.columns.length);

  return {
    beforeReliability: params.inspectionBefore.reliability,
    afterReliability: reinspected.reliability,
    beforeIssueCounts: params.inspectionBefore.issueCounts,
    afterIssueCounts: reinspected.issueCounts,
    beforeRowCount: params.rows.length,
    afterRowCount: cleaned.rows.length,
    beforeColumnCount: params.columns.length,
    afterColumnCount: cleaned.columns.length,
    totalCellsModified,
    totalRowsRemoved,
    totalColumnsRemoved,
    diffs: cleaned.diffs,
    afterPreviewRows: cleaned.rows.slice(0, 25),
    afterColumns: cleaned.columns,
  };
}

export function rowsToCsvString(
  columns: string[],
  rows: Array<Record<string, string>>
): string {
  const data = rows.map((r) => columns.map((c) => r[c] ?? ''));
  return Papa.unparse({ fields: columns, data });
}

export function rowsToXlsxBuffer(
  columns: string[],
  rows: Array<Record<string, string>>,
  sheetName = 'Cleaned_Data'
): Buffer {
  const aoa: string[][] = [
    columns,
    ...rows.map((r) => columns.map((c) => (r[c] !== undefined && r[c] !== null ? String(r[c]) : ''))),
  ];
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  const safeSheet = sheetName.replace(/[\\/?*[\]:]/g, '_').slice(0, 31) || 'Cleaned_Data';
  XLSX.utils.book_append_sheet(wb, ws, safeSheet);
  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
}
