export type IssueCategory =
  | 'missing'
  | 'duplicate'
  | 'outlier'
  | 'inconsistent'
  | 'invalid'
  | 'suspicious';

export type IssueSeverity = 'critical' | 'high' | 'medium' | 'low';

export type InferredColumnType =
  | 'numeric'
  | 'categorical'
  | 'date'
  | 'boolean'
  | 'email'
  | 'url'
  | 'identifier'
  | 'text';

export interface HistogramBin {
  bin: string;
  count: number;
  isOutlierBin: boolean;
}

export interface ColumnStats {
  min?: number;
  max?: number;
  mean?: number;
  median?: number;
  stdDev?: number;
  q1?: number;
  q3?: number;
  iqr?: number;
  mad?: number;
  topValues: Array<{ value: string; count: number }>;
  histogram?: HistogramBin[];
}

export interface ColumnProfile {
  name: string;
  index: number;
  inferredType: InferredColumnType;
  totalCount: number;
  nonNullCount: number;
  missingCount: number;
  missingPct: number;
  uniqueCount: number;
  duplicateKeyCount: number;
  outlierCount: number;
  inconsistentCount: number;
  invalidCount: number;
  suspiciousCount: number;
  qualityScore: number;
  stats: ColumnStats;
  notes: string[];
}

export interface CellIssue {
  rowIndex: number;
  column: string;
  category: IssueCategory;
  severity: IssueSeverity;
  value: string;
  reason: string;
  algorithm?: string;
  expected?: string;
  suggestedFix?: string;
  duplicateGroupId?: string;
  originalRowIndex?: number;
}

export interface DuplicateGroup {
  groupId: string;
  matchType: 'exact' | 'key_conflict';
  matchReason: string;
  matchingColumns: string[];
  differingColumns: string[];
  rows: Array<{
    rowIndex: number;
    rowData: Record<string, string>;
  }>;
}

export interface ProblematicRow {
  rowIndex: number;
  rowData: Record<string, string>;
  issues: CellIssue[];
  categories: IssueCategory[];
  highestSeverity: IssueSeverity;
  anomalyScore: number;
}

export type CleaningActionType =
  | 'impute_median'
  | 'impute_mean'
  | 'impute_mode'
  | 'drop_missing_rows'
  | 'drop_duplicates'
  | 'normalize_case_trim'
  | 'standardize_dates'
  | 'winsorize_outliers'
  | 'drop_outliers'
  | 'replace_sentinels_null'
  | 'drop_constant_column'
  | 'coerce_numeric_null'
  | 'drop_invalid_rows'
  | 'normalize_booleans';

export interface CleaningRecommendation {
  id: string;
  category: IssueCategory;
  severity: IssueSeverity;
  title: string;
  description: string;
  detailedExplanation?: string;
  exampleValues?: string[];
  impact: string;
  targetColumns: string[];
  affectedRowCount: number;
  actionType: CleaningActionType;
  availableActions: Array<{ type: CleaningActionType; label: string }>;
  approved: boolean;
  applied: boolean;
  estimatedScoreGain: number;
}

export interface ReliabilityFormulaItem {
  dimension: 'Completeness' | 'Uniqueness' | 'Validity' | 'Consistency' | 'Anomaly Integrity';
  weightPct: number;
  rawMetricLabel: string;
  defectRatePct: number;
  penaltyMultiplier: number;
  subscore: number;
  weightedContribution: number;
}

export interface ReliabilityBreakdown {
  overallScore: number;
  completeness: number;
  uniqueness: number;
  validity: number;
  consistency: number;
  anomalyIntegrity: number;
  grade: 'Excellent' | 'Good' | 'Fair' | 'At Risk' | 'Critical';
  formulaBreakdown?: ReliabilityFormulaItem[];
}

export interface IssueSummaryCounts {
  missing: number;
  duplicate: number;
  outlier: number;
  inconsistent: number;
  invalid: number;
  suspicious: number;
  total: number;
}

export type ValidationRuleType =
  | 'not_null'
  | 'range'
  | 'regex'
  | 'allowed_values'
  | 'unique';

export interface CustomValidationRule {
  id: string;
  name: string;
  column: string;
  ruleType: ValidationRuleType;
  min?: number;
  max?: number;
  pattern?: string;
  allowedValues?: string[];
  severity: IssueSeverity;
  createdAt: string;
}

export interface HeatmapRowSegment {
  label: string;
  startRow: number;
  endRow: number;
  countsByColumn: Record<string, number>;
  ratesByColumn: Record<string, number>;
}

export interface CleaningAuditEntry {
  id: string;
  title: string;
  actionType: CleaningActionType | 'cell_edit' | 'duplicate_resolve';
  targetColumns: string[];
  rowsAffected: number;
  timestamp: string;
}

export interface CorrectionHistoryEntry {
  id: string;
  rowIndex: number;
  column: string;
  oldValue: string;
  newValue: string;
  actionType: 'cell_edit' | 'duplicate_remove' | 'bulk_clean';
  reason: string;
  timestamp: string;
}

export interface CleaningPreviewDiff {
  rowIndex: number;
  column: string;
  beforeValue: string;
  afterValue: string;
  changeType: 'modified_cell' | 'removed_row' | 'removed_column';
  operationTitle: string;
}

export interface CleaningPreviewResult {
  beforeReliability: ReliabilityBreakdown;
  afterReliability: ReliabilityBreakdown;
  beforeIssueCounts: IssueSummaryCounts;
  afterIssueCounts: IssueSummaryCounts;
  beforeRowCount: number;
  afterRowCount: number;
  beforeColumnCount: number;
  afterColumnCount: number;
  totalCellsModified: number;
  totalRowsRemoved: number;
  totalColumnsRemoved: number;
  diffs: CleaningPreviewDiff[];
  afterPreviewRows: Array<Record<string, string>>;
  afterColumns: string[];
}

export interface DatasetInspection {
  id: string;
  fileName: string;
  fileType: 'csv' | 'xlsx' | 'xls';
  fileSizeBytes: number;
  originalStoredName: string;
  originalSha256?: string;
  inspectedAt: string;
  rowCount: number;
  columnCount: number;
  columns: string[];
  reliability: ReliabilityBreakdown;
  issueCounts: IssueSummaryCounts;
  columnProfiles: ColumnProfile[];
  problematicRows: ProblematicRow[];
  totalProblematicRows: number;
  duplicateGroups?: DuplicateGroup[];
  heatmapSegments?: HeatmapRowSegment[];
  customRules?: CustomValidationRule[];
  previewRows: Array<Record<string, string>>;
  recommendations: CleaningRecommendation[];
  isCleaned: boolean;
  cleanedAt?: string;
  hasPendingReinspection?: boolean;
  baselineReliability?: ReliabilityBreakdown;
  baselineIssueCounts?: IssueSummaryCounts;
  baselineRowCount?: number;
  baselineProblematicRowsCount?: number;
  cleaningAuditLog: CleaningAuditEntry[];
  correctionHistory?: CorrectionHistoryEntry[];
}

export interface InspectionListItem {
  id: string;
  datasetKey?: string;
  fileName: string;
  fileType: 'csv' | 'xlsx' | 'xls';
  fileSizeBytes: number;
  inspectedAt: string;
  cleanedAt?: string;
  rowCount: number;
  columnCount: number;
  reliabilityScore: number;
  grade: ReliabilityBreakdown['grade'];
  totalIssues: number;
  isCleaned: boolean;
  baselineScore?: number;
  runCount?: number;
  cleaningOpsCount?: number;
}

export interface DashboardSummary {
  totalDatasets: number;
  averageReliabilityScore: number;
  totalIssuesDetected: number;
  cleanedDatasetsCount: number;
  history: InspectionListItem[];
}
