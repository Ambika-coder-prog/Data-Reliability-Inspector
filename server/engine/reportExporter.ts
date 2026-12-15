import type { DatasetInspection } from '../../src/types/idri';

function escapeHtml(str: string): string {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function generateHtmlAuditReport(inspection: DatasetInspection): string {
  const {
    fileName,
    inspectedAt,
    rowCount,
    columnCount,
    reliability,
    issueCounts,
    columnProfiles,
    problematicRows,
    cleaningAuditLog,
    isCleaned,
    baselineReliability,
  } = inspection;

  const colRowsHtml = columnProfiles
    .map(
      (col) => `
      <tr>
        <td><strong>${escapeHtml(col.name)}</strong></td>
        <td><code>${escapeHtml(col.inferredType)}</code></td>
        <td class="num">${col.nonNullCount.toLocaleString()} / ${col.totalCount.toLocaleString()}</td>
        <td class="num">${col.missingPct}%</td>
        <td class="num">${col.uniqueCount.toLocaleString()}</td>
        <td class="num">${col.outlierCount + col.invalidCount + col.inconsistentCount + col.suspiciousCount}</td>
        <td class="num"><strong>${col.qualityScore}/100</strong></td>
      </tr>`
    )
    .join('');

  const issueRowsHtml = problematicRows
    .slice(0, 60)
    .map(
      (pr) => `
      <tr>
        <td class="num">#${pr.rowIndex + 1}</td>
        <td>${escapeHtml(pr.highestSeverity.toUpperCase())}</td>
        <td>${escapeHtml(pr.categories.join(', '))}</td>
        <td>${pr.issues.map((i) => `<div><strong>${escapeHtml(i.column)}</strong>: ${escapeHtml(i.reason)}</div>`).join('')}</td>
      </tr>`
    )
    .join('');

  const auditHtml =
    cleaningAuditLog.length > 0
      ? `<h2>Cleaning Operations Audit Trail</h2>
         <table>
           <thead><tr><th>Operation</th><th>Target Columns</th><th class="num">Rows Affected</th><th>Timestamp</th></tr></thead>
           <tbody>
             ${cleaningAuditLog
               .map(
                 (a) =>
                   `<tr><td>${escapeHtml(a.title)}</td><td>${escapeHtml(a.targetColumns.join(', '))}</td><td class="num">${a.rowsAffected}</td><td>${escapeHtml(new Date(a.timestamp).toLocaleString())}</td></tr>`
               )
               .join('')}
           </tbody>
         </table>`
      : '';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>IDRI Inspection Report — ${escapeHtml(fileName)}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #070b18; color: #e2e8f0; margin: 0; padding: 40px; line-height: 1.55; }
    .container { max-width: 1080px; margin: 0 auto; }
    .header { border-bottom: 1px solid #1e293b; padding-bottom: 24px; margin-bottom: 32px; display: flex; justify-content: space-between; align-items: flex-end; }
    .brand { font-size: 13px; letter-spacing: 0.08em; color: #60a5fa; font-weight: 600; text-transform: uppercase; }
    h1 { margin: 6px 0 4px; font-size: 28px; color: #f8fafc; }
    .meta { color: #94a3b8; font-size: 13px; }
    .score-box { text-align: right; }
    .score-num { font-size: 44px; font-weight: 700; color: #60a5fa; line-height: 1; }
    .grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 16px; margin-bottom: 32px; }
    .card { background: #0f172a; border: 1px solid #1e293b; border-radius: 10px; padding: 16px; }
    .card-label { font-size: 12px; color: #94a3b8; margin-bottom: 6px; }
    .card-val { font-size: 22px; font-weight: 700; color: #f8fafc; font-variant-numeric: tabular-nums; }
    h2 { font-size: 18px; color: #f1f5f9; margin: 32px 0 12px; border-bottom: 1px solid #1e293b; padding-bottom: 8px; }
    table { width: 100%; border-collapse: collapse; font-size: 13px; background: #0b1120; border: 1px solid #1e293b; border-radius: 8px; overflow: hidden; }
    th, td { padding: 10px 12px; border-bottom: 1px solid #1e293b; text-align: left; vertical-align: top; }
    th { background: #111827; color: #94a3b8; font-weight: 600; }
    .num { text-align: right; font-variant-numeric: tabular-nums; }
    code { background: #1e293b; padding: 2px 6px; border-radius: 4px; font-size: 12px; color: #93c5fd; }
    .footer { margin-top: 40px; padding-top: 16px; border-top: 1px solid #1e293b; font-size: 12px; color: #64748b; }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <div>
        <div class="brand">Intelligent Data Reliability Inspector (IDRI)</div>
        <h1>${escapeHtml(fileName)}</h1>
        <div class="meta">Inspected ${escapeHtml(new Date(inspectedAt).toLocaleString())} · ${rowCount.toLocaleString()} rows · ${columnCount} columns · Status: ${isCleaned ? 'Cleaned Copy Evaluated' : 'Raw Dataset'}</div>
      </div>
      <div class="score-box">
        <div class="meta">Reliability Score</div>
        <div class="score-num">${reliability.overallScore}/100</div>
        <div class="meta">${escapeHtml(reliability.grade)}${baselineReliability ? ` (Baseline: ${baselineReliability.overallScore}/100)` : ''}</div>
      </div>
    </div>

    <div class="grid">
      <div class="card"><div class="card-label">Completeness</div><div class="card-val">${reliability.completeness}%</div></div>
      <div class="card"><div class="card-label">Uniqueness</div><div class="card-val">${reliability.uniqueness}%</div></div>
      <div class="card"><div class="card-label">Validity</div><div class="card-val">${reliability.validity}%</div></div>
      <div class="card"><div class="card-label">Total Detected Issues</div><div class="card-val">${issueCounts.total.toLocaleString()}</div></div>
    </div>

    <h2>Issue Distribution Breakdown</h2>
    <table>
      <thead><tr><th>Missing</th><th>Duplicates</th><th>Outliers</th><th>Inconsistent</th><th>Invalid</th><th>Suspicious</th></tr></thead>
      <tbody>
        <tr>
          <td class="num">${issueCounts.missing}</td>
          <td class="num">${issueCounts.duplicate}</td>
          <td class="num">${issueCounts.outlier}</td>
          <td class="num">${issueCounts.inconsistent}</td>
          <td class="num">${issueCounts.invalid}</td>
          <td class="num">${issueCounts.suspicious}</td>
        </tr>
      </tbody>
    </table>

    <h2>Column-Wise Quality Analysis</h2>
    <table>
      <thead>
        <tr>
          <th>Column</th><th>Inferred Type</th><th class="num">Non-Null</th><th class="num">Missing %</th><th class="num">Unique</th><th class="num">Anomalies</th><th class="num">Quality Score</th>
        </tr>
      </thead>
      <tbody>${colRowsHtml}</tbody>
    </table>

    ${auditHtml}

    <h2>Problematic Rows Sample (${Math.min(60, problematicRows.length)} of ${inspection.totalProblematicRows})</h2>
    <table>
      <thead><tr><th class="num">Row</th><th>Severity</th><th>Categories</th><th>Detected Issues</th></tr></thead>
      <tbody>${issueRowsHtml || '<tr><td colspan="4">No problematic rows detected.</td></tr>'}</tbody>
    </table>

    <div class="footer">
      Generated by Intelligent Data Reliability Inspector (IDRI) · "Trust Your Data Before You Trust Your Decisions." · Original uploaded file preserved untouched.
    </div>
  </div>
</body>
</html>`;
}
