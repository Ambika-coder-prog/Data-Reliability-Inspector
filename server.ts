import crypto from 'crypto';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'fs';
import multer from 'multer';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import {
  applyCleaningOperations,
  inspectDataset,
  parseDatasetBuffer,
  previewCleaningOperations,
  rowsToCsvString,
  rowsToXlsxBuffer,
} from './server/engine/inspector.ts';
import { generatePdfAuditReport } from './server/engine/pdfReport.ts';
import { generateHtmlAuditReport } from './server/engine/reportExporter.ts';
import { buildSampleCsv, SAMPLE_DATASETS, type SampleDatasetSpec } from './server/engine/samples.ts';
import type {
  CleaningActionType,
  CleaningAuditEntry,
  CorrectionHistoryEntry,
  CustomValidationRule,
  DashboardSummary,
  DatasetInspection,
  DuplicateGroup,
  InspectionListItem,
  IssueSeverity,
  ValidationRuleType,
} from './src/types/idri.ts';
import { validateCellValue } from './src/utils/cellValidation.ts';

const PORT = Number(process.env.PORT) || 3000;
const STORAGE_ROOT = path.resolve(process.cwd(), '.idri_storage');
const ORIGINALS_DIR = path.join(STORAGE_ROOT, 'originals');
const DATASETS_DIR = path.join(STORAGE_ROOT, 'datasets');
const INSPECTIONS_DIR = path.join(STORAGE_ROOT, 'inspections');

for (const dir of [STORAGE_ROOT, ORIGINALS_DIR, DATASETS_DIR, INSPECTIONS_DIR]) {
  fs.mkdirSync(dir, { recursive: true });
}

interface StoredDatasetRows {
  originalColumns: string[];
  originalRows: Array<Record<string, string>>;
  activeColumns: string[];
  activeRows: Array<Record<string, string>>;
}

function saveInspection(inspection: DatasetInspection) {
  fs.writeFileSync(
    path.join(INSPECTIONS_DIR, `${inspection.id}.json`),
    JSON.stringify(inspection, null, 2),
    'utf8'
  );
}

function loadInspection(id: string): DatasetInspection | null {
  const safeId = id.replace(/[^a-zA-Z0-9_-]/g, '');
  const p = path.join(INSPECTIONS_DIR, `${safeId}.json`);
  if (!fs.existsSync(p)) return null;
  return JSON.parse(fs.readFileSync(p, 'utf8')) as DatasetInspection;
}

function saveDatasetRows(id: string, data: StoredDatasetRows) {
  const safeId = id.replace(/[^a-zA-Z0-9_-]/g, '');
  fs.writeFileSync(path.join(DATASETS_DIR, `${safeId}.json`), JSON.stringify(data), 'utf8');
}

function loadDatasetRows(id: string): StoredDatasetRows | null {
  const safeId = id.replace(/[^a-zA-Z0-9_-]/g, '');
  const p = path.join(DATASETS_DIR, `${safeId}.json`);
  if (!fs.existsSync(p)) return null;
  return JSON.parse(fs.readFileSync(p, 'utf8')) as StoredDatasetRows;
}

function getLatestActivityMs(item: DatasetInspection): number {
  const inspectedMs = new Date(item.inspectedAt).getTime() || 0;
  const cleanedMs = item.cleanedAt ? new Date(item.cleanedAt).getTime() || 0 : 0;
  return Math.max(inspectedMs, cleanedMs);
}

function listAllInspections(): DatasetInspection[] {
  const files = fs.readdirSync(INSPECTIONS_DIR).filter((f) => f.endsWith('.json'));
  const items: DatasetInspection[] = [];
  for (const f of files) {
    try {
      const parsed = JSON.parse(
        fs.readFileSync(path.join(INSPECTIONS_DIR, f), 'utf8')
      ) as DatasetInspection;
      items.push(parsed);
    } catch {
      // Skip malformed cache file
    }
  }
  return items.sort((a, b) => getLatestActivityMs(b) - getLatestActivityMs(a));
}

function buildDashboardSummary(): DashboardSummary {
  const all = listAllInspections();

  // Group by unique dataset identity (SHA-256 content hash, falling back to id)
  // and keep the latest completed inspection for each unique dataset.
  const groups = new Map<string, DatasetInspection[]>();
  for (const item of all) {
    const key = item.originalSha256 || item.id;
    const list = groups.get(key) ?? [];
    list.push(item);
    groups.set(key, list);
  }

  const uniqueEntries: Array<{ latest: DatasetInspection; runCount: number; key: string }> = [];
  for (const [key, list] of groups.entries()) {
    // list is already sorted newest-first by getLatestActivityMs
    uniqueEntries.push({ latest: list[0], runCount: list.length, key });
  }
  uniqueEntries.sort(
    (a, b) => getLatestActivityMs(b.latest) - getLatestActivityMs(a.latest)
  );

  const totalDatasets = uniqueEntries.length;
  const averageReliabilityScore =
    totalDatasets > 0
      ? Number(
          (
            uniqueEntries.reduce((sum, entry) => sum + entry.latest.reliability.overallScore, 0) /
            totalDatasets
          ).toFixed(1)
        )
      : 0;
  const totalIssuesDetected = uniqueEntries.reduce(
    (sum, entry) => sum + entry.latest.issueCounts.total,
    0
  );
  const cleanedDatasetsCount = uniqueEntries.filter(
    (entry) =>
      entry.latest.isCleaned &&
      ((entry.latest.cleaningAuditLog?.length ?? 0) > 0 ||
        (entry.latest.correctionHistory?.length ?? 0) > 0)
  ).length;

  const history: InspectionListItem[] = uniqueEntries.map(({ latest, runCount, key }) => ({
    id: latest.id,
    datasetKey: key,
    fileName: latest.fileName,
    fileType: latest.fileType,
    fileSizeBytes: latest.fileSizeBytes,
    inspectedAt: latest.inspectedAt,
    cleanedAt: latest.cleanedAt,
    rowCount: latest.rowCount,
    columnCount: latest.columnCount,
    reliabilityScore: latest.reliability.overallScore,
    grade: latest.reliability.grade,
    totalIssues: latest.issueCounts.total,
    isCleaned:
      latest.isCleaned &&
      ((latest.cleaningAuditLog?.length ?? 0) > 0 || (latest.correctionHistory?.length ?? 0) > 0),
    baselineScore: latest.baselineReliability?.overallScore,
    runCount,
    cleaningOpsCount:
      (latest.cleaningAuditLog?.length ?? 0) + (latest.correctionHistory?.length ?? 0),
  }));

  return {
    totalDatasets,
    averageReliabilityScore,
    totalIssuesDetected,
    cleanedDatasetsCount,
    history,
  };
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 25 * 1024 * 1024 },
});

async function startServer() {
  const app = express();

  app.use((req, res, next) => {
    const origin = req.headers.origin;
    if (origin) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Credentials', 'true');
    } else {
      res.setHeader('Access-Control-Allow-Origin', '*');
    }
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
    res.setHeader(
      'Access-Control-Allow-Headers',
      'Content-Type, Authorization, X-Requested-With, Accept'
    );
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.use(express.json({ limit: '35mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'IDRI Inspection Engine' });
  });

  app.get('/api/samples', (_req, res) => {
    res.json({ samples: SAMPLE_DATASETS });
  });

  app.get('/api/inspections', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json(buildDashboardSummary());
  });

  app.get('/api/inspections/:id', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const item = loadInspection(req.params.id);
    if (!item) {
      res.status(404).json({ error: 'Inspection record not found.' });
      return;
    }
    res.json(item);
  });

  app.post('/api/inspect', upload.single('file'), (req, res) => {
    try {
      if (!req.file) {
        res.status(400).json({ error: 'No dataset file provided.' });
        return;
      }

      const originalName = req.file.originalname || 'dataset.csv';
      const parsed = parseDatasetBuffer(req.file.buffer, originalName);

      const id = `insp_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
      const safeFileName = originalName.replace(/[^a-zA-Z0-9._-]/g, '_');
      const originalStoredName = `${id}_${safeFileName}`;
      const originalSha256 = crypto.createHash('sha256').update(req.file.buffer).digest('hex');

      // Save original uploaded file completely untouched
      fs.writeFileSync(path.join(ORIGINALS_DIR, originalStoredName), req.file.buffer);

      saveDatasetRows(id, {
        originalColumns: parsed.columns,
        originalRows: parsed.rows,
        activeColumns: parsed.columns,
        activeRows: parsed.rows,
      });

      const inspection = inspectDataset({
        id,
        fileName: originalName,
        fileType: parsed.fileType,
        fileSizeBytes: req.file.size,
        originalStoredName,
        originalSha256,
        columns: parsed.columns,
        rows: parsed.rows,
      });

      saveInspection(inspection);
      res.status(201).json(inspection);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to inspect dataset.';
      res.status(400).json({ error: message });
    }
  });

  app.post('/api/inspect-raw', (req, res) => {
    try {
      const { fileName, base64Content } = req.body as {
        fileName?: string;
        base64Content?: string;
      };
      if (!fileName || typeof base64Content !== 'string' || base64Content.length === 0) {
        res.status(400).json({ error: 'No dataset file payload provided.' });
        return;
      }

      const buffer = Buffer.from(base64Content, 'base64');
      if (buffer.byteLength > 25 * 1024 * 1024) {
        res.status(400).json({ error: 'Uploaded file exceeds the 25 MB maximum size limit.' });
        return;
      }

      const parsed = parseDatasetBuffer(buffer, fileName);
      const id = `insp_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
      const safeFileName = fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
      const originalStoredName = `${id}_${safeFileName}`;
      const originalSha256 = crypto.createHash('sha256').update(buffer).digest('hex');

      fs.writeFileSync(path.join(ORIGINALS_DIR, originalStoredName), buffer);

      saveDatasetRows(id, {
        originalColumns: parsed.columns,
        originalRows: parsed.rows,
        activeColumns: parsed.columns,
        activeRows: parsed.rows,
      });

      const inspection = inspectDataset({
        id,
        fileName,
        fileType: parsed.fileType,
        fileSizeBytes: buffer.byteLength,
        originalStoredName,
        originalSha256,
        columns: parsed.columns,
        rows: parsed.rows,
      });

      saveInspection(inspection);
      res.status(201).json(inspection);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to inspect dataset.';
      res.status(400).json({ error: message });
    }
  });

  app.post('/api/inspect-sample', (req, res) => {
    try {
      const sampleKey = req.body?.sampleKey as SampleDatasetSpec['key'];
      if (!['ecommerce', 'healthcare', 'iot_telemetry'].includes(sampleKey)) {
        res.status(400).json({ error: 'Invalid sample dataset identifier.' });
        return;
      }
      const { fileName, csvContent } = buildSampleCsv(sampleKey);
      const buffer = Buffer.from(csvContent, 'utf8');
      const id = `insp_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
      const originalStoredName = `${id}_${fileName}`;
      const originalSha256 = crypto.createHash('sha256').update(buffer).digest('hex');

      fs.writeFileSync(path.join(ORIGINALS_DIR, originalStoredName), buffer);

      const parsed = parseDatasetBuffer(buffer, fileName);
      saveDatasetRows(id, {
        originalColumns: parsed.columns,
        originalRows: parsed.rows,
        activeColumns: parsed.columns,
        activeRows: parsed.rows,
      });

      const inspection = inspectDataset({
        id,
        fileName,
        fileType: 'csv',
        fileSizeBytes: buffer.byteLength,
        originalStoredName,
        originalSha256,
        columns: parsed.columns,
        rows: parsed.rows,
      });

      saveInspection(inspection);
      res.status(201).json(inspection);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to load sample dataset.';
      res.status(500).json({ error: message });
    }
  });

  // Custom Data Validation Rules
  app.post('/api/inspections/:id/rules', (req, res) => {
    try {
      const existing = loadInspection(req.params.id);
      const storedRows = loadDatasetRows(req.params.id);
      if (!existing || !storedRows) {
        res.status(404).json({ error: 'Inspection record not found.' });
        return;
      }

      const { name, column, ruleType, min, max, pattern, allowedValues, severity } = req.body as {
        name?: string;
        column?: string;
        ruleType?: ValidationRuleType;
        min?: number;
        max?: number;
        pattern?: string;
        allowedValues?: string[];
        severity?: IssueSeverity;
      };

      if (!column || !storedRows.activeColumns.includes(column)) {
        res.status(400).json({ error: 'Please select a valid column for the validation rule.' });
        return;
      }
      if (!ruleType || !['not_null', 'range', 'regex', 'allowed_values', 'unique'].includes(ruleType)) {
        res.status(400).json({ error: 'Invalid validation rule type.' });
        return;
      }
      if (ruleType === 'regex') {
        if (!pattern || !pattern.trim()) {
          res.status(400).json({ error: 'Regular expression pattern cannot be empty.' });
          return;
        }
        try {
          new RegExp(pattern);
        } catch {
          res.status(400).json({ error: 'Invalid regular expression syntax.' });
          return;
        }
      }
      if (ruleType === 'range' && min === undefined && max === undefined) {
        res.status(400).json({ error: 'Specify at least a minimum or maximum bound for a range rule.' });
        return;
      }
      if (ruleType === 'allowed_values' && (!allowedValues || allowedValues.length === 0)) {
        res.status(400).json({ error: 'Provide at least one allowed value.' });
        return;
      }

      const newRule: CustomValidationRule = {
        id: `rule_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
        name: name?.trim() || `${column} ${ruleType}`,
        column,
        ruleType,
        min,
        max,
        pattern,
        allowedValues,
        severity: severity ?? 'high',
        createdAt: new Date().toISOString(),
      };

      const nextRules = [...(existing.customRules ?? []), newRule];
      const reinspected = inspectDataset({
        id: existing.id,
        fileName: existing.fileName,
        fileType: existing.fileType,
        fileSizeBytes: existing.fileSizeBytes,
        originalStoredName: existing.originalStoredName,
        originalSha256: existing.originalSha256,
        columns: storedRows.activeColumns,
        rows: storedRows.activeRows,
        customRules: nextRules,
        existingState: {
          inspectedAt: existing.inspectedAt,
          isCleaned: existing.isCleaned,
          cleanedAt: existing.cleanedAt,
          hasPendingReinspection: existing.hasPendingReinspection,
          baselineReliability: existing.baselineReliability,
          baselineIssueCounts: existing.baselineIssueCounts,
          baselineRowCount: existing.baselineRowCount,
          baselineProblematicRowsCount: existing.baselineProblematicRowsCount,
          cleaningAuditLog: existing.cleaningAuditLog,
          correctionHistory: existing.correctionHistory,
        },
      });

      saveInspection(reinspected);
      res.status(201).json(reinspected);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to add validation rule.';
      res.status(400).json({ error: message });
    }
  });

  app.delete('/api/inspections/:id/rules/:ruleId', (req, res) => {
    const existing = loadInspection(req.params.id);
    const storedRows = loadDatasetRows(req.params.id);
    if (!existing || !storedRows) {
      res.status(404).json({ error: 'Inspection record not found.' });
      return;
    }

    const nextRules = (existing.customRules ?? []).filter((r) => r.id !== req.params.ruleId);
    const reinspected = inspectDataset({
      id: existing.id,
      fileName: existing.fileName,
      fileType: existing.fileType,
      fileSizeBytes: existing.fileSizeBytes,
      originalStoredName: existing.originalStoredName,
      originalSha256: existing.originalSha256,
      columns: storedRows.activeColumns,
      rows: storedRows.activeRows,
      customRules: nextRules,
      existingState: {
        inspectedAt: existing.inspectedAt,
        isCleaned: existing.isCleaned,
        cleanedAt: existing.cleanedAt,
        hasPendingReinspection: existing.hasPendingReinspection,
        baselineReliability: existing.baselineReliability,
        baselineIssueCounts: existing.baselineIssueCounts,
        baselineRowCount: existing.baselineRowCount,
        baselineProblematicRowsCount: existing.baselineProblematicRowsCount,
        cleaningAuditLog: existing.cleaningAuditLog,
        correctionHistory: existing.correctionHistory,
      },
    });

    saveInspection(reinspected);
    res.json(reinspected);
  });

  // Dry-run cleaning preview (never modifies stored dataset or original file)
  app.post('/api/inspections/:id/preview-cleaning', (req, res) => {
    try {
      const existing = loadInspection(req.params.id);
      const storedRows = loadDatasetRows(req.params.id);
      if (!existing || !storedRows) {
        res.status(404).json({ error: 'Inspection record not found.' });
        return;
      }

      const approvedActions = req.body?.approvedActions as Array<{
        id: string;
        title: string;
        actionType: CleaningActionType;
        targetColumns: string[];
      }>;

      if (!Array.isArray(approvedActions) || approvedActions.length === 0) {
        res.status(400).json({ error: 'Select at least one cleaning action to preview.' });
        return;
      }

      const preview = previewCleaningOperations({
        columns: storedRows.activeColumns,
        rows: storedRows.activeRows,
        approvedActions,
        inspectionBefore: existing,
      });

      res.json(preview);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Preview generation failed.';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/inspections/:id/clean', (req, res) => {
    try {
      const existing = loadInspection(req.params.id);
      const storedRows = loadDatasetRows(req.params.id);
      if (!existing || !storedRows) {
        res.status(404).json({ error: 'Inspection record not found.' });
        return;
      }

      const approvedActions = req.body?.approvedActions as Array<{
        id: string;
        title: string;
        actionType: CleaningActionType;
        targetColumns: string[];
      }>;

      if (!Array.isArray(approvedActions) || approvedActions.length === 0) {
        res.status(400).json({ error: 'Select at least one approved cleaning action to apply.' });
        return;
      }

      const baselineReliability = existing.baselineReliability ?? existing.reliability;
      const baselineIssueCounts = existing.baselineIssueCounts ?? existing.issueCounts;
      const baselineRowCount = existing.baselineRowCount ?? existing.rowCount;
      const baselineProblematicRowsCount =
        existing.baselineProblematicRowsCount ?? existing.totalProblematicRows;

      const cleaned = applyCleaningOperations({
        columns: storedRows.activeColumns,
        rows: storedRows.activeRows,
        approvedActions,
        inspectionBefore: existing,
      });

      saveDatasetRows(existing.id, {
        ...storedRows,
        activeColumns: cleaned.columns,
        activeRows: cleaned.rows,
      });

      const nowIso = new Date().toISOString();
      const updatedAuditLog = [...existing.cleaningAuditLog, ...cleaned.auditLog];
      const bulkHistoryEntries: CorrectionHistoryEntry[] = cleaned.diffs.slice(0, 100).map((d, i) => ({
        id: `corr_bulk_${Date.now()}_${i}`,
        rowIndex: d.rowIndex,
        column: d.column,
        oldValue: d.beforeValue,
        newValue: d.afterValue,
        actionType: 'bulk_clean',
        reason: d.operationTitle,
        timestamp: nowIso,
      }));
      const updatedCorrectionHistory = [
        ...(existing.correctionHistory ?? []),
        ...bulkHistoryEntries,
      ];

      const reinspected = inspectDataset({
        id: existing.id,
        fileName: existing.fileName,
        fileType: existing.fileType,
        fileSizeBytes: existing.fileSizeBytes,
        originalStoredName: existing.originalStoredName,
        originalSha256: existing.originalSha256,
        columns: cleaned.columns,
        rows: cleaned.rows,
        customRules: existing.customRules ?? [],
        existingState: {
          inspectedAt: existing.inspectedAt,
          isCleaned: true,
          cleanedAt: nowIso,
          hasPendingReinspection: false,
          baselineReliability,
          baselineIssueCounts,
          baselineRowCount,
          baselineProblematicRowsCount,
          cleaningAuditLog: updatedAuditLog,
          correctionHistory: updatedCorrectionHistory,
        },
      });

      saveInspection(reinspected);
      res.json(reinspected);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Cleaning failed.';
      res.status(500).json({ error: message });
    }
  });

  // Save a verified cell-level correction (marks dataset pending re-inspection)
  app.post('/api/inspections/:id/correct-cell', (req, res) => {
    try {
      const existing = loadInspection(req.params.id);
      const storedRows = loadDatasetRows(req.params.id);
      if (!existing || !storedRows) {
        res.status(404).json({ error: 'Inspection record not found.' });
        return;
      }

      const { rowIndex, column, newValue, reason } = req.body as {
        rowIndex?: number;
        column?: string;
        newValue?: string;
        reason?: string;
      };

      if (
        typeof rowIndex !== 'number' ||
        !Number.isInteger(rowIndex) ||
        rowIndex < 0 ||
        rowIndex >= storedRows.activeRows.length
      ) {
        res.status(400).json({ error: 'Invalid row index for correction.' });
        return;
      }
      if (!column || !storedRows.activeColumns.includes(column)) {
        res.status(400).json({ error: 'Invalid target column for correction.' });
        return;
      }
      if (typeof newValue !== 'string') {
        res.status(400).json({ error: 'Correction value must be provided as text.' });
        return;
      }

      const colProfile = existing.columnProfiles.find((p) => p.name === column);
      const validation = validateCellValue({
        column,
        value: newValue,
        inferredType: colProfile?.inferredType ?? 'text',
        customRules: existing.customRules ?? [],
        columnMedian: colProfile?.stats.median,
      });

      if (!validation.valid) {
        res.status(400).json({ error: validation.error || 'Entered value failed validation rules.' });
        return;
      }

      const trimmedNewValue = newValue.trim();
      const hasUniqueRule = (existing.customRules ?? []).some(
        (r) => r.column === column && r.ruleType === 'unique'
      );
      if (hasUniqueRule) {
        const conflictIdx = storedRows.activeRows.findIndex(
          (row, idx) => idx !== rowIndex && (row[column] ?? '').trim() === trimmedNewValue
        );
        if (conflictIdx !== -1) {
          res.status(400).json({
            error: `Unique constraint violation: "${trimmedNewValue}" already exists in row #${conflictIdx + 1}.`,
          });
          return;
        }
      }

      const baselineReliability = existing.baselineReliability ?? existing.reliability;
      const baselineIssueCounts = existing.baselineIssueCounts ?? existing.issueCounts;
      const baselineRowCount = existing.baselineRowCount ?? existing.rowCount;
      const baselineProblematicRowsCount =
        existing.baselineProblematicRowsCount ?? existing.totalProblematicRows;

      const oldValue = storedRows.activeRows[rowIndex][column] ?? '';
      const nextRows = storedRows.activeRows.map((row, idx) =>
        idx === rowIndex ? { ...row, [column]: trimmedNewValue } : row
      );

      saveDatasetRows(existing.id, {
        ...storedRows,
        activeRows: nextRows,
      });

      const nowIso = new Date().toISOString();
      const historyEntry: CorrectionHistoryEntry = {
        id: `corr_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
        rowIndex,
        column,
        oldValue: oldValue.trim() === '' ? '(empty)' : oldValue,
        newValue: trimmedNewValue,
        actionType: 'cell_edit',
        reason: reason?.trim() || `Manual correction in "${column}"`,
        timestamp: nowIso,
      };
      const auditEntry: CleaningAuditEntry = {
        id: historyEntry.id,
        title: `Corrected Row #${rowIndex + 1} (${column})`,
        actionType: 'cell_edit',
        targetColumns: [column],
        rowsAffected: 1,
        timestamp: nowIso,
      };

      const updatedProblematicRows = existing.problematicRows.map((pr) =>
        pr.rowIndex === rowIndex
          ? {
              ...pr,
              rowData: { ...pr.rowData, [column]: trimmedNewValue },
            }
          : pr
      );

      const updated: DatasetInspection = {
        ...existing,
        previewRows: nextRows.slice(0, 100),
        problematicRows: updatedProblematicRows,
        isCleaned: true,
        cleanedAt: nowIso,
        hasPendingReinspection: true,
        baselineReliability,
        baselineIssueCounts,
        baselineRowCount,
        baselineProblematicRowsCount,
        cleaningAuditLog: [...existing.cleaningAuditLog, auditEntry],
        correctionHistory: [...(existing.correctionHistory ?? []), historyEntry],
      };

      saveInspection(updated);
      res.json(updated);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to save cell correction.';
      res.status(500).json({ error: msg });
    }
  });

  // Resolve a reviewed duplicate group by explicitly confirming which duplicate row(s) to remove
  app.post('/api/inspections/:id/resolve-duplicate', (req, res) => {
    try {
      const existing = loadInspection(req.params.id);
      const storedRows = loadDatasetRows(req.params.id);
      if (!existing || !storedRows) {
        res.status(404).json({ error: 'Inspection record not found.' });
        return;
      }

      const { groupId, keepRowIndex, removeRowIndices } = req.body as {
        groupId?: string;
        keepRowIndex?: number | null;
        removeRowIndices?: number[];
      };

      if (!Array.isArray(removeRowIndices)) {
        res.status(400).json({ error: 'Specify duplicate row indices to confirm resolution.' });
        return;
      }

      const uniqueRemove = [...new Set(removeRowIndices)].filter(
        (idx) => Number.isInteger(idx) && idx >= 0 && idx < storedRows.activeRows.length
      );
      if (uniqueRemove.length !== removeRowIndices.length) {
        res.status(400).json({ error: 'One or more duplicate row indices are out of range.' });
        return;
      }
      if (keepRowIndex !== null && keepRowIndex !== undefined && uniqueRemove.includes(keepRowIndex)) {
        res.status(400).json({ error: 'The record selected to keep cannot also be removed.' });
        return;
      }

      if (uniqueRemove.length === 0) {
        res.json(existing);
        return;
      }

      const baselineReliability = existing.baselineReliability ?? existing.reliability;
      const baselineIssueCounts = existing.baselineIssueCounts ?? existing.issueCounts;
      const baselineRowCount = existing.baselineRowCount ?? existing.rowCount;
      const baselineProblematicRowsCount =
        existing.baselineProblematicRowsCount ?? existing.totalProblematicRows;

      const removeSet = new Set(uniqueRemove);
      const nowIso = new Date().toISOString();

      const newHistoryEntries: CorrectionHistoryEntry[] = uniqueRemove
        .sort((a, b) => a - b)
        .map((rIdx) => {
          const rowSnapshot = storedRows.activeRows[rIdx] ?? {};
          const summaryVal = storedRows.activeColumns
            .slice(0, 3)
            .map((c) => `${c}=${rowSnapshot[c] ?? ''}`)
            .join(', ');
          return {
            id: `corr_dup_${Date.now()}_${rIdx}`,
            rowIndex: rIdx,
            column: '(Full Row)',
            oldValue: summaryVal || `Row #${rIdx + 1}`,
            newValue: '(Removed confirmed duplicate)',
            actionType: 'duplicate_remove',
            reason:
              keepRowIndex !== null && keepRowIndex !== undefined
                ? `Reviewed duplicate group: kept Row #${keepRowIndex + 1}, removed Row #${rIdx + 1}`
                : `Removed confirmed duplicate Row #${rIdx + 1}`,
            timestamp: nowIso,
          };
        });

      const auditEntry: CleaningAuditEntry = {
        id: `dup_resolve_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
        title:
          keepRowIndex !== null && keepRowIndex !== undefined
            ? `Resolved duplicate group (kept Row #${keepRowIndex + 1})`
            : `Removed ${uniqueRemove.length} confirmed duplicate row(s)`,
        actionType: 'duplicate_resolve',
        targetColumns: ['(All Columns)'],
        rowsAffected: uniqueRemove.length,
        timestamp: nowIso,
      };

      const nextActiveRows = storedRows.activeRows.filter((_, idx) => !removeSet.has(idx));
      saveDatasetRows(existing.id, {
        ...storedRows,
        activeRows: nextActiveRows,
      });

      // Re-index remaining problematic rows and duplicate groups cleanly until Re-run Inspection executes
      const remapIndex = (oldIdx: number): number => {
        let removedBefore = 0;
        for (const r of uniqueRemove) {
          if (r < oldIdx) removedBefore++;
        }
        return oldIdx - removedBefore;
      };

      const nextProblematicRows = existing.problematicRows
        .filter((pr) => !removeSet.has(pr.rowIndex))
        .map((pr) => {
          const nextIdx = remapIndex(pr.rowIndex);
          const nextIssues = pr.issues
            .filter((iss) => !(groupId && iss.duplicateGroupId === groupId && iss.category === 'duplicate'))
            .map((iss) => ({
              ...iss,
              rowIndex: nextIdx,
              originalRowIndex:
                iss.originalRowIndex !== undefined && !removeSet.has(iss.originalRowIndex)
                  ? remapIndex(iss.originalRowIndex)
                  : iss.originalRowIndex,
            }));
          return {
            ...pr,
            rowIndex: nextIdx,
            issues: nextIssues,
          };
        })
        .filter((pr) => pr.issues.length > 0);

      const nextDuplicateGroups: DuplicateGroup[] = (existing.duplicateGroups ?? [])
        .filter((g) => g.groupId !== groupId)
        .map((g) => ({
          ...g,
          rows: g.rows
            .filter((r) => !removeSet.has(r.rowIndex))
            .map((r) => ({ ...r, rowIndex: remapIndex(r.rowIndex) })),
        }))
        .filter((g) => g.rows.length > 1);

      const updated: DatasetInspection = {
        ...existing,
        rowCount: nextActiveRows.length,
        previewRows: nextActiveRows.slice(0, 100),
        problematicRows: nextProblematicRows,
        duplicateGroups: nextDuplicateGroups,
        isCleaned: true,
        cleanedAt: nowIso,
        hasPendingReinspection: true,
        baselineReliability,
        baselineIssueCounts,
        baselineRowCount,
        baselineProblematicRowsCount,
        cleaningAuditLog: [...existing.cleaningAuditLog, auditEntry],
        correctionHistory: [...(existing.correctionHistory ?? []), ...newHistoryEntries],
      };

      saveInspection(updated);
      res.json(updated);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to resolve duplicate record.';
      res.status(500).json({ error: msg });
    }
  });

  app.post('/api/inspections/:id/reset-cleaning', (req, res) => {
    const existing = loadInspection(req.params.id);
    const storedRows = loadDatasetRows(req.params.id);
    if (!existing || !storedRows) {
      res.status(404).json({ error: 'Inspection record not found.' });
      return;
    }

    saveDatasetRows(existing.id, {
      ...storedRows,
      activeColumns: storedRows.originalColumns,
      activeRows: storedRows.originalRows,
    });

    const reinspected = inspectDataset({
      id: existing.id,
      fileName: existing.fileName,
      fileType: existing.fileType,
      fileSizeBytes: existing.fileSizeBytes,
      originalStoredName: existing.originalStoredName,
      originalSha256: existing.originalSha256,
      columns: storedRows.originalColumns,
      rows: storedRows.originalRows,
      customRules: existing.customRules ?? [],
      existingState: {
        inspectedAt: existing.inspectedAt,
        isCleaned: false,
        hasPendingReinspection: false,
        cleaningAuditLog: [],
        correctionHistory: [],
      },
    });

    saveInspection(reinspected);
    res.json(reinspected);
  });

  app.get('/api/inspections/:id/export/csv', (req, res) => {
    const existing = loadInspection(req.params.id);
    const storedRows = loadDatasetRows(req.params.id);
    if (!existing || !storedRows) {
      res.status(404).json({ error: 'Inspection record not found.' });
      return;
    }

    const variant = req.query.variant === 'original' ? 'original' : 'cleaned';
    const baseName = existing.fileName.replace(/\.[^.]+$/, '');

    if (variant === 'original') {
      const originalPath = path.join(ORIGINALS_DIR, existing.originalStoredName);
      if (fs.existsSync(originalPath)) {
        res.setHeader(
          'Content-Disposition',
          `attachment; filename="${baseName}_original.${existing.fileType}"`
        );
        res.sendFile(originalPath);
        return;
      }
      const csv = rowsToCsvString(storedRows.originalColumns, storedRows.originalRows);
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${baseName}_original.csv"`);
      res.send(csv);
      return;
    }

    const csv = rowsToCsvString(storedRows.activeColumns, storedRows.activeRows);
    const exportSuffix =
      existing.isCleaned || (existing.correctionHistory?.length ?? 0) > 0
        ? 'corrected'
        : 'cleaned';
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${baseName}_${exportSuffix}.csv"`);
    res.send(csv);
  });

  app.get('/api/inspections/:id/export/xlsx', (req, res) => {
    const existing = loadInspection(req.params.id);
    const storedRows = loadDatasetRows(req.params.id);
    if (!existing || !storedRows) {
      res.status(404).json({ error: 'Inspection record not found.' });
      return;
    }

    const baseName = existing.fileName.replace(/\.[^.]+$/, '');
    const buffer = rowsToXlsxBuffer(
      storedRows.activeColumns,
      storedRows.activeRows,
      existing.isCleaned ? 'Cleaned_Dataset' : 'Inspected_Dataset'
    );
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader('Content-Disposition', `attachment; filename="${baseName}_cleaned.xlsx"`);
    res.send(buffer);
  });

  app.get('/api/inspections/:id/export/report', async (req, res) => {
    try {
      const existing = loadInspection(req.params.id);
      if (!existing) {
        res.status(404).json({ error: 'Inspection record not found.' });
        return;
      }

      const format =
        req.query.format === 'json' ? 'json' : req.query.format === 'pdf' ? 'pdf' : 'html';
      const baseName = existing.fileName.replace(/\.[^.]+$/, '');

      if (format === 'json') {
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader(
          'Content-Disposition',
          `attachment; filename="${baseName}_inspection_report.json"`
        );
        res.send(JSON.stringify(existing, null, 2));
        return;
      }

      if (format === 'pdf') {
        const pdfBuffer = await generatePdfAuditReport(existing);
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader(
          'Content-Disposition',
          `attachment; filename="${baseName}_inspection_report.pdf"`
        );
        res.send(pdfBuffer);
        return;
      }

      const html = generateHtmlAuditReport(existing);
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${baseName}_inspection_report.html"`
      );
      res.send(html);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to generate report.';
      res.status(500).json({ error: msg });
    }
  });

  app.post('/api/inspections/:id/reinspect', (req, res) => {
    try {
      const existing = loadInspection(req.params.id);
      const storedRows = loadDatasetRows(req.params.id);
      if (!existing || !storedRows) {
        res.status(404).json({ error: 'Inspection record not found.' });
        return;
      }

      const reinspected = inspectDataset({
        id: existing.id,
        fileName: existing.fileName,
        fileType: existing.fileType,
        fileSizeBytes: existing.fileSizeBytes,
        originalStoredName: existing.originalStoredName,
        originalSha256: existing.originalSha256,
        columns: storedRows.activeColumns,
        rows: storedRows.activeRows,
        customRules: existing.customRules ?? [],
        existingState: {
          inspectedAt: new Date().toISOString(),
          isCleaned: existing.isCleaned,
          cleanedAt: existing.cleanedAt,
          hasPendingReinspection: false,
          baselineReliability: existing.baselineReliability,
          baselineIssueCounts: existing.baselineIssueCounts,
          baselineRowCount: existing.baselineRowCount,
          baselineProblematicRowsCount: existing.baselineProblematicRowsCount,
          cleaningAuditLog: existing.cleaningAuditLog,
          correctionHistory: existing.correctionHistory ?? [],
        },
      });

      saveInspection(reinspected);
      res.json(reinspected);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Re-inspection failed.';
      res.status(500).json({ error: msg });
    }
  });

  app.delete('/api/inspections/:id', (req, res) => {
    const existing = loadInspection(req.params.id);
    if (!existing) {
      res.status(404).json({ error: 'Inspection record not found.' });
      return;
    }

    const targetHash = existing.originalSha256;
    const all = listAllInspections();
    const toDelete = targetHash
      ? all.filter((item) => item.originalSha256 === targetHash || item.id === existing.id)
      : [existing];

    for (const item of toDelete) {
      const safeId = item.id.replace(/[^a-zA-Z0-9_-]/g, '');
      const inspPath = path.join(INSPECTIONS_DIR, `${safeId}.json`);
      const dsPath = path.join(DATASETS_DIR, `${safeId}.json`);
      const origPath = path.join(ORIGINALS_DIR, item.originalStoredName);
      for (const p of [inspPath, dsPath, origPath]) {
        if (fs.existsSync(p)) fs.unlinkSync(p);
      }
    }

    res.json({ deleted: true, id: existing.id, removedCount: toDelete.length });
  });

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Error handler for Multer file size / malformed multipart uploads
  app.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        res.status(400).json({ error: 'Uploaded file exceeds the 25 MB maximum size limit.' });
        return;
      }
      res.status(400).json({ error: `File upload error: ${err.message}` });
      return;
    }
    if (err) {
      const msg = err instanceof Error ? err.message : 'Unexpected server error.';
      res.status(500).json({ error: msg });
      return;
    }
    next();
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`IDRI server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start IDRI server:', err);
  process.exit(1);
});
