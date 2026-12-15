import type { CustomValidationRule, InferredColumnType } from '../types/idri';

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
const SLASH_YMD_RE = /^\d{4}\/\d{1,2}\/\d{1,2}$/;

const PERSONAL_OR_ASSESSED_FIELD_RE =
  /(?:^|[^a-z0-9])(name|student|first_name|last_name|full_name|email|phone|mobile|address|dob|birth|age|marks|mark|score|grade|gpa|id|roll|roll_no|student_id|salary|wage|diagnosis)(?:$|[^a-z0-9])/i;

export function isMissingToken(raw: string | undefined | null): boolean {
  if (raw === undefined || raw === null) return true;
  return MISSING_TOKENS.has(String(raw).trim().toLowerCase());
}

export function parseStrictNumericValue(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed || isMissingToken(trimmed)) return null;
  const normalized = trimmed.replace(/[$,\s]/g, '');
  if (!/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(normalized)) return null;
  const num = Number(normalized);
  return Number.isFinite(num) ? num : null;
}

export function isValidCalendarDateString(raw: string): { valid: boolean; iso?: string } {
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
  } else if (
    ISO_DATE_RE.test(t) ||
    US_DATE_RE.test(t) ||
    EU_DATE_RE.test(t) ||
    SLASH_YMD_RE.test(t)
  ) {
    return { valid: false };
  } else if (/^[A-Za-z]{3,9}\s+\d{1,2},?\s+\d{4}$/.test(t) && !Number.isNaN(Date.parse(t))) {
    return { valid: true, iso: new Date(Date.parse(t)).toISOString().slice(0, 10) };
  } else {
    return { valid: false };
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

export function getExpectedConstraintLabel(
  column: string,
  inferredType: InferredColumnType,
  customRules: CustomValidationRule[] = []
): string {
  const lowerCol = column.toLowerCase();
  const hints: string[] = [];

  if (/(?:^|[^a-z0-9])(age|years_old)(?:$|[^a-z0-9])/i.test(lowerCol)) {
    hints.push('Integer/number between 0 and 120');
  } else if (
    /(?:^|[^a-z0-9])(pct|percent|percentage|humidity_pct|discount_pct|marks|mark|exam_marks|student_marks|quiz_marks)(?:$|[^a-z0-9])/i.test(
      lowerCol
    )
  ) {
    hints.push('Number between 0 and 100');
  } else if (/(?:^|[^a-z0-9])(heart_rate|bpm)(?:$|[^a-z0-9])/i.test(lowerCol)) {
    hints.push('Number between 20 and 240 bpm');
  } else if (/(?:^|[^a-z0-9])(systolic_bp|diastolic_bp)(?:$|[^a-z0-9])/i.test(lowerCol)) {
    hints.push('Number between 40 and 260 mmHg');
  } else if (inferredType === 'email') {
    hints.push('Valid email format (name@domain.tld)');
  } else if (inferredType === 'url') {
    hints.push('Valid URL (https://example.com)');
  } else if (inferredType === 'date') {
    hints.push('Valid calendar date (YYYY-MM-DD)');
  } else if (inferredType === 'boolean') {
    hints.push('true/false, Yes/No, or 1/0');
  } else if (inferredType === 'numeric') {
    const forbidsNegative =
      /(?:^|[^a-z0-9])(age|price|cost|amount|revenue|salary|wage|qty|quantity|count|stock|weight|height|distance|duration|bp|systolic|diastolic|heart_rate|bpm|glucose|rpm|discount|pct|percent|humidity|score|marks|mark)(?:$|[^a-z0-9])/i.test(
        lowerCol
      );
    hints.push(forbidsNegative ? 'Non-negative finite number (>= 0)' : 'Finite numeric value');
  }

  for (const rule of customRules) {
    if (rule.column !== column) continue;
    if (rule.ruleType === 'range') {
      hints.push(`Rule "${rule.name}": ${rule.min ?? '-∞'} to ${rule.max ?? '+∞'}`);
    } else if (rule.ruleType === 'regex' && rule.pattern) {
      hints.push(`Rule "${rule.name}": matches /${rule.pattern}/`);
    } else if (rule.ruleType === 'allowed_values' && rule.allowedValues?.length) {
      hints.push(`Allowed: ${rule.allowedValues.join(', ')}`);
    }
  }

  return hints.join(' · ') || `Valid ${inferredType} value`;
}

export function canSuggestMissingValue(
  column: string,
  inferredType: InferredColumnType,
  topValues: Array<{ value: string; count: number }>,
  nonNullCount: number
): { value: string | null; note: string } {
  if (PERSONAL_OR_ASSESSED_FIELD_RE.test(column)) {
    return {
      value: null,
      note: 'Manual entry required — IDRI never invents missing personal details, ages, marks, or identifiers.',
    };
  }

  // Only suggest a missing value when it can be reliably derived (e.g. dominant single value >= 85% of non-null rows in categorical/boolean metadata)
  if (
    (inferredType === 'categorical' || inferredType === 'boolean') &&
    topValues.length > 0 &&
    nonNullCount >= 4 &&
    topValues[0].count / nonNullCount >= 0.85
  ) {
    return {
      value: topValues[0].value,
      note: `Reliably derived from dominant category (${topValues[0].count}/${nonNullCount} rows). Verify before saving.`,
    };
  }

  return {
    value: null,
    note: 'Manual entry required — no reliably derivable default exists for this field.',
  };
}

export function validateCellValue(params: {
  column: string;
  value: string;
  inferredType: InferredColumnType;
  customRules?: CustomValidationRule[];
  columnMedian?: number;
}): { valid: boolean; error?: string } {
  const { column, value, inferredType, customRules = [], columnMedian } = params;
  const trimmed = value.trim();

  if (isMissingToken(trimmed)) {
    return {
      valid: false,
      error: `Value for "${column}" cannot be empty or a missing placeholder.`,
    };
  }

  const lowerCol = column.toLowerCase();

  // Check custom validation rules first
  for (const rule of customRules) {
    if (rule.column !== column) continue;
    if (rule.ruleType === 'range') {
      const num = parseStrictNumericValue(trimmed);
      if (num === null) {
        return {
          valid: false,
          error: `Rule "${rule.name}" requires a numeric value.`,
        };
      }
      if (rule.min !== undefined && num < rule.min) {
        return {
          valid: false,
          error: `Rule "${rule.name}": ${num} is below minimum ${rule.min}.`,
        };
      }
      if (rule.max !== undefined && num > rule.max) {
        return {
          valid: false,
          error: `Rule "${rule.name}": ${num} exceeds maximum ${rule.max}.`,
        };
      }
    } else if (rule.ruleType === 'regex' && rule.pattern) {
      try {
        const re = new RegExp(rule.pattern);
        if (!re.test(trimmed)) {
          return {
            valid: false,
            error: `Rule "${rule.name}": "${trimmed}" does not match /${rule.pattern}/.`,
          };
        }
      } catch {
        // Ignore invalid regex definition
      }
    } else if (rule.ruleType === 'allowed_values' && rule.allowedValues?.length) {
      if (!rule.allowedValues.includes(trimmed)) {
        return {
          valid: false,
          error: `Rule "${rule.name}": must be one of [${rule.allowedValues.join(', ')}].`,
        };
      }
    }
  }

  if (inferredType === 'email') {
    if (!EMAIL_RE.test(trimmed)) {
      return {
        valid: false,
        error: `Invalid email format "${trimmed}". Expected format: name@domain.tld`,
      };
    }
    return { valid: true };
  }

  if (inferredType === 'url') {
    if (!URL_RE.test(trimmed)) {
      return {
        valid: false,
        error: `Invalid URL "${trimmed}". Expected format: https://example.com`,
      };
    }
    return { valid: true };
  }

  if (inferredType === 'date') {
    const res = isValidCalendarDateString(trimmed);
    if (!res.valid) {
      return {
        valid: false,
        error: `Invalid calendar date "${trimmed}". Expected format: YYYY-MM-DD`,
      };
    }
    return { valid: true };
  }

  if (inferredType === 'boolean') {
    const l = trimmed.toLowerCase();
    if (!['true', 'false', 'yes', 'no', 'y', 'n', '1', '0'].includes(l)) {
      return {
        valid: false,
        error: `Invalid boolean value "${trimmed}". Expected true/false, Yes/No, or 1/0.`,
      };
    }
    return { valid: true };
  }

  if (inferredType === 'numeric') {
    const num = parseStrictNumericValue(trimmed);
    if (num === null) {
      return {
        valid: false,
        error: `"${trimmed}" is not a valid number for numeric column "${column}".`,
      };
    }
    if (SENTINEL_NUMBERS.has(num)) {
      return {
        valid: false,
        error: `${num} is a sentinel placeholder code, not a real measurement.`,
      };
    }

    const isAge = /(?:^|[^a-z0-9])(age|years_old)(?:$|[^a-z0-9])/i.test(lowerCol);
    const isPct = /(?:^|[^a-z0-9])(pct|percent|percentage|humidity_pct|discount_pct)(?:$|[^a-z0-9])/i.test(
      lowerCol
    );
    const isMarks = /(?:^|[^a-z0-9])(marks|mark|exam_marks|student_marks|quiz_marks)(?:$|[^a-z0-9])/i.test(
      lowerCol
    );
    const isHeartRate = /(?:^|[^a-z0-9])(heart_rate|bpm)(?:$|[^a-z0-9])/i.test(lowerCol);
    const isBP = /(?:^|[^a-z0-9])(systolic_bp|diastolic_bp)(?:$|[^a-z0-9])/i.test(lowerCol);
    const forbidsNegative =
      /(?:^|[^a-z0-9])(age|price|cost|amount|revenue|salary|wage|qty|quantity|count|stock|weight|height|distance|duration|bp|systolic|diastolic|heart_rate|bpm|glucose|rpm|discount|pct|percent|humidity|score|marks|mark)(?:$|[^a-z0-9])/i.test(
        lowerCol
      );

    if (isAge && (num < 0 || num > 120)) {
      return {
        valid: false,
        error: `Age value (${num}) out of range. Expected 0 <= age <= 120.`,
      };
    }
    if ((isPct || (isMarks && (columnMedian === undefined || columnMedian <= 150))) && (num < 0 || num > 100)) {
      return {
        valid: false,
        error: `${isMarks ? 'Marks' : 'Percentage'} value (${num}) out of range. Expected 0 to 100.`,
      };
    }
    if (isHeartRate && (num < 20 || num > 240)) {
      return {
        valid: false,
        error: `Heart rate (${num}) out of physiological range (20–240 bpm).`,
      };
    }
    if (isBP && (num < 40 || num > 260)) {
      return {
        valid: false,
        error: `Blood pressure (${num}) out of physiological range (40–260 mmHg).`,
      };
    }
    if (forbidsNegative && num < 0) {
      return {
        valid: false,
        error: `Negative value (${num}) is not allowed for "${column}" (>= 0 expected).`,
      };
    }
  }

  return { valid: true };
}
