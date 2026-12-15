import { useState } from 'react';
import { Plus, ShieldAlert, Trash2 } from 'lucide-react';
import type {
  CustomValidationRule,
  IssueSeverity,
  ValidationRuleType,
} from '../types/idri';

interface CustomRulesPanelProps {
  columns: string[];
  rules: CustomValidationRule[];
  onAddRule: (rule: {
    name: string;
    column: string;
    ruleType: ValidationRuleType;
    min?: number;
    max?: number;
    pattern?: string;
    allowedValues?: string[];
    severity: IssueSeverity;
  }) => Promise<void>;
  onDeleteRule: (ruleId: string) => Promise<void>;
  isUpdating: boolean;
}

export function CustomRulesPanel({
  columns,
  rules,
  onAddRule,
  onDeleteRule,
  isUpdating,
}: CustomRulesPanelProps) {
  const [name, setName] = useState('');
  const [column, setColumn] = useState(columns[0] ?? '');
  const [ruleType, setRuleType] = useState<ValidationRuleType>('range');
  const [minVal, setMinVal] = useState('');
  const [maxVal, setMaxVal] = useState('');
  const [pattern, setPattern] = useState('');
  const [allowedText, setAllowedText] = useState('');
  const [severity, setSeverity] = useState<IssueSeverity>('high');
  const [formError, setFormError] = useState<string | null>(null);

  const selectedCol = columns.includes(column) ? column : columns[0] ?? '';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!selectedCol) return;

    if (ruleType === 'range' && minVal.trim() === '' && maxVal.trim() === '') {
      setFormError('Specify at least a minimum or maximum value.');
      return;
    }
    if (ruleType === 'regex') {
      if (!pattern.trim()) {
        setFormError('Enter a regular expression pattern.');
        return;
      }
      try {
        new RegExp(pattern.trim());
      } catch {
        setFormError('Invalid regular expression syntax.');
        return;
      }
    }
    if (ruleType === 'allowed_values' && !allowedText.trim()) {
      setFormError('Enter comma-separated allowed values.');
      return;
    }

    await onAddRule({
      name: name.trim() || `${selectedCol} ${ruleType}`,
      column: selectedCol,
      ruleType,
      min: minVal.trim() !== '' ? Number(minVal) : undefined,
      max: maxVal.trim() !== '' ? Number(maxVal) : undefined,
      pattern: ruleType === 'regex' ? pattern.trim() : undefined,
      allowedValues:
        ruleType === 'allowed_values'
          ? allowedText
              .split(',')
              .map((v) => v.trim())
              .filter(Boolean)
          : undefined,
      severity,
    });

    setName('');
    setMinVal('');
    setMaxVal('');
    setPattern('');
    setAllowedText('');
  };

  const describeRule = (r: CustomValidationRule): string => {
    if (r.ruleType === 'not_null') return 'Must not be empty or null';
    if (r.ruleType === 'unique') return 'All non-null values must be unique';
    if (r.ruleType === 'range') return `Numeric range [${r.min ?? '-∞'}, ${r.max ?? '+∞'}]`;
    if (r.ruleType === 'regex') return `Matches regex /${r.pattern}/`;
    if (r.ruleType === 'allowed_values') return `In [${(r.allowedValues ?? []).join(', ')}]`;
    return r.ruleType;
  };

  return (
    <div className="glass-panel rounded-xl p-6 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h2 className="font-display text-base font-semibold text-white">
            Custom Data Validation Rules
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Define domain constraints dynamically. Adding or removing rules immediately re-scores
            the dataset and updates all charts.
          </p>
        </div>
        <div className="text-xs font-mono text-blue-300 tabular-nums shrink-0">
          {rules.length} active rule{rules.length === 1 ? '' : 's'}
        </div>
      </div>

      {formError && (
        <div className="rounded-lg border border-rose-500/35 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200">
          {formError}
        </div>
      )}

      <form onSubmit={(e) => void handleSubmit(e)} className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
        <div className="md:col-span-3">
          <label className="block text-[11px] text-slate-400 mb-1">Rule Label</label>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Valid Unit Price"
            className="w-full px-3 py-2 rounded-lg text-xs bg-[#040712] border border-white/[0.12] text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-blue-400"
          />
        </div>

        <div className="md:col-span-2">
          <label className="block text-[11px] text-slate-400 mb-1">Column</label>
          <select
            value={selectedCol}
            onChange={(e) => setColumn(e.target.value)}
            className="w-full px-3 py-2 rounded-lg text-xs bg-[#040712] border border-white/[0.12] text-slate-200 focus:outline-none focus:border-blue-400"
          >
            {columns.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>

        <div className="md:col-span-2">
          <label className="block text-[11px] text-slate-400 mb-1">Rule Type</label>
          <select
            value={ruleType}
            onChange={(e) => setRuleType(e.target.value as ValidationRuleType)}
            className="w-full px-3 py-2 rounded-lg text-xs bg-[#040712] border border-white/[0.12] text-slate-200 focus:outline-none focus:border-blue-400"
          >
            <option value="range">Numeric Range</option>
            <option value="not_null">Not Null / Required</option>
            <option value="regex">Regex Pattern</option>
            <option value="allowed_values">Allowed Values</option>
            <option value="unique">Unique Values</option>
          </select>
        </div>

        <div className="md:col-span-3">
          {ruleType === 'range' && (
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Min</label>
                <input
                  type="number"
                  step="any"
                  value={minVal}
                  onChange={(e) => setMinVal(e.target.value)}
                  placeholder="0"
                  className="w-full px-2.5 py-2 rounded-lg text-xs bg-[#040712] border border-white/[0.12] text-slate-200 focus:outline-none focus:border-blue-400"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Max</label>
                <input
                  type="number"
                  step="any"
                  value={maxVal}
                  onChange={(e) => setMaxVal(e.target.value)}
                  placeholder="1000"
                  className="w-full px-2.5 py-2 rounded-lg text-xs bg-[#040712] border border-white/[0.12] text-slate-200 focus:outline-none focus:border-blue-400"
                />
              </div>
            </div>
          )}

          {ruleType === 'regex' && (
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">Regex Pattern</label>
              <input
                type="text"
                value={pattern}
                onChange={(e) => setPattern(e.target.value)}
                placeholder="^ORD-\d{5}$"
                className="w-full px-3 py-2 rounded-lg text-xs font-mono bg-[#040712] border border-white/[0.12] text-slate-200 focus:outline-none focus:border-blue-400"
              />
            </div>
          )}

          {ruleType === 'allowed_values' && (
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">Comma-Separated List</label>
              <input
                type="text"
                value={allowedText}
                onChange={(e) => setAllowedText(e.target.value)}
                placeholder="Electronics, Apparel"
                className="w-full px-3 py-2 rounded-lg text-xs bg-[#040712] border border-white/[0.12] text-slate-200 focus:outline-none focus:border-blue-400"
              />
            </div>
          )}

          {(ruleType === 'not_null' || ruleType === 'unique') && (
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">Severity</label>
              <select
                value={severity}
                onChange={(e) => setSeverity(e.target.value as IssueSeverity)}
                className="w-full px-3 py-2 rounded-lg text-xs bg-[#040712] border border-white/[0.12] text-slate-200 focus:outline-none focus:border-blue-400"
              >
                <option value="critical">Critical</option>
                <option value="high">High</option>
                <option value="medium">Medium</option>
                <option value="low">Low</option>
              </select>
            </div>
          )}
        </div>

        <div className="md:col-span-2 flex items-center gap-2">
          <button
            type="submit"
            disabled={isUpdating}
            className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold text-white bg-gradient-to-r from-blue-600 to-violet-600 hover:from-blue-500 hover:to-violet-500 transition-all cursor-pointer disabled:opacity-50 whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{isUpdating ? 'Applying…' : 'Add Rule'}</span>
          </button>
        </div>
      </form>

      {rules.length > 0 && (
        <div className="divide-y divide-white/[0.06] border border-white/[0.08] rounded-lg overflow-hidden">
          {rules.map((r) => (
            <div
              key={r.id}
              className="px-4 py-3 bg-white/[0.02] flex flex-wrap items-center justify-between gap-3 text-xs"
            >
              <div className="flex flex-wrap items-center gap-2.5 min-w-0">
                <ShieldAlert className="w-4 h-4 text-blue-400 shrink-0" />
                <span className="font-semibold text-white">{r.name}</span>
                <span className="text-slate-600" aria-hidden="true">
                  ·
                </span>
                <span className="font-mono text-blue-300">{r.column}</span>
                <span className="text-slate-600" aria-hidden="true">
                  ·
                </span>
                <span className="text-slate-300">{describeRule(r)}</span>
                <span className="text-slate-600" aria-hidden="true">
                  ·
                </span>
                <span className="capitalize text-amber-400">{r.severity}</span>
              </div>

              <button
                type="button"
                disabled={isUpdating}
                onClick={() => void onDeleteRule(r.id)}
                aria-label={`Remove rule ${r.name}`}
                className="inline-flex items-center gap-1 text-slate-400 hover:text-rose-400 transition-colors cursor-pointer disabled:opacity-50"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Remove</span>
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
