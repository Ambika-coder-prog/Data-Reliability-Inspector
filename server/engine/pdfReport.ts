import PDFDocument from 'pdfkit';
import type { DatasetInspection } from '../../src/types/idri';

export async function generatePdfAuditReport(inspection: DatasetInspection): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margin: 44,
      info: {
        Title: `IDRI Inspection Report - ${inspection.fileName}`,
        Author: 'Intelligent Data Reliability Inspector (IDRI)',
      },
    });

    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const pageWidth = doc.page.width - doc.page.margins.left - doc.page.margins.right;

    const ensureSpace = (neededHeight: number) => {
      if (doc.y + neededHeight > doc.page.height - doc.page.margins.bottom) {
        doc.addPage();
      }
    };

    const drawSectionTitle = (title: string) => {
      ensureSpace(44);
      doc.moveDown(0.7);
      doc.font('Helvetica-Bold').fontSize(13).fillColor('#1e3a8a').text(title);
      doc
        .moveTo(doc.page.margins.left, doc.y + 3)
        .lineTo(doc.page.margins.left + pageWidth, doc.y + 3)
        .strokeColor('#cbd5e1')
        .lineWidth(0.75)
        .stroke();
      doc.moveDown(0.5);
    };

    // Header Banner
    doc
      .rect(doc.page.margins.left, doc.y, pageWidth, 74)
      .fill('#0b1224');

    const headerTop = doc.y + 12;
    doc
      .font('Helvetica-Bold')
      .fontSize(9)
      .fillColor('#60a5fa')
      .text('INTELLIGENT DATA RELIABILITY INSPECTOR (IDRI)', doc.page.margins.left + 14, headerTop);

    doc
      .font('Helvetica-Bold')
      .fontSize(17)
      .fillColor('#ffffff')
      .text(inspection.fileName, doc.page.margins.left + 14, headerTop + 14, {
        width: pageWidth - 150,
      });

    doc
      .font('Helvetica')
      .fontSize(8.5)
      .fillColor('#cbd5e1')
      .text(
        `Inspected ${new Date(inspection.inspectedAt).toLocaleString()} · ${inspection.rowCount.toLocaleString()} rows × ${inspection.columnCount} columns · ${inspection.fileType.toUpperCase()}`,
        doc.page.margins.left + 14,
        headerTop + 38
      );

    // Score Box on right of banner
    doc
      .font('Helvetica')
      .fontSize(8.5)
      .fillColor('#94a3b8')
      .text('RELIABILITY SCORE', doc.page.margins.left + pageWidth - 135, headerTop + 2, {
        width: 120,
        align: 'right',
      });
    doc
      .font('Helvetica-Bold')
      .fontSize(24)
      .fillColor('#60a5fa')
      .text(
        `${inspection.reliability.overallScore}/100`,
        doc.page.margins.left + pageWidth - 135,
        headerTop + 15,
        { width: 120, align: 'right' }
      );
    doc
      .font('Helvetica-Bold')
      .fontSize(9)
      .fillColor('#e2e8f0')
      .text(inspection.reliability.grade, doc.page.margins.left + pageWidth - 135, headerTop + 44, {
        width: 120,
        align: 'right',
      });

    doc.y = headerTop + 72;

    if (inspection.originalSha256) {
      doc
        .font('Helvetica')
        .fontSize(8)
        .fillColor('#475569')
        .text(`Original Untouched SHA-256: ${inspection.originalSha256}`);
    }

    // Before vs After Cleaning Comparison if cleaned
    if (inspection.isCleaned && inspection.baselineReliability && inspection.baselineIssueCounts) {
      drawSectionTitle('Before vs. After Cleaning Comparison');
      const base = inspection.baselineReliability;
      const cur = inspection.reliability;
      const delta = cur.overallScore - base.overallScore;
      doc
        .font('Helvetica')
        .fontSize(9.5)
        .fillColor('#0f172a')
        .text(
          `Reliability Score improved from ${base.overallScore}/100 (${base.grade}) to ${cur.overallScore}/100 (${cur.grade}) [${delta >= 0 ? '+' : ''}${delta} pts].`
        );
      doc.text(
        `Total Issues reduced from ${inspection.baselineIssueCounts.total} to ${inspection.issueCounts.total}. Row count: ${inspection.baselineRowCount ?? inspection.rowCount} -> ${inspection.rowCount}.`
      );
    }

    // Transparent Score Formula Breakdown
    drawSectionTitle('Data Reliability Score Formula Breakdown');
    const formulaItems = inspection.reliability.formulaBreakdown ?? [];
    doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#334155');
    const fY = doc.y;
    doc.text('Dimension', doc.page.margins.left, fY, { width: 120 });
    doc.text('Weight', doc.page.margins.left + 125, fY, { width: 55, align: 'right' });
    doc.text('Observed Defect Rate', doc.page.margins.left + 185, fY, { width: 165 });
    doc.text('Subscore', doc.page.margins.left + 355, fY, { width: 65, align: 'right' });
    doc.text('Weighted', doc.page.margins.left + 425, fY, { width: 75, align: 'right' });
    doc.moveDown(0.4);

    doc.font('Helvetica').fontSize(8.5).fillColor('#0f172a');
    for (const item of formulaItems) {
      ensureSpace(18);
      const y = doc.y;
      doc.text(item.dimension, doc.page.margins.left, y, { width: 120 });
      doc.text(`${item.weightPct}%`, doc.page.margins.left + 125, y, { width: 55, align: 'right' });
      doc.text(`${item.rawMetricLabel} (${item.defectRatePct}%)`, doc.page.margins.left + 185, y, {
        width: 165,
      });
      doc.text(`${item.subscore}/100`, doc.page.margins.left + 355, y, {
        width: 65,
        align: 'right',
      });
      doc.text(`+${item.weightedContribution.toFixed(2)}`, doc.page.margins.left + 425, y, {
        width: 75,
        align: 'right',
      });
      doc.moveDown(0.35);
    }

    // Issue Summary
    drawSectionTitle('Detected Issue Distribution');
    const ic = inspection.issueCounts;
    doc
      .font('Helvetica')
      .fontSize(9.5)
      .fillColor('#0f172a')
      .text(
        `Total Issues: ${ic.total}   |   Missing: ${ic.missing}   |   Duplicates: ${ic.duplicate}   |   Outliers: ${ic.outlier}   |   Inconsistent: ${ic.inconsistent}   |   Invalid: ${ic.invalid}   |   Suspicious: ${ic.suspicious}`
      );

    // Column-Wise Quality Analysis
    drawSectionTitle('Column-Wise Quality Analysis');
    const cY = doc.y;
    doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#334155');
    doc.text('Column', doc.page.margins.left, cY, { width: 135 });
    doc.text('Type', doc.page.margins.left + 140, cY, { width: 65 });
    doc.text('Missing', doc.page.margins.left + 210, cY, { width: 65, align: 'right' });
    doc.text('Unique', doc.page.margins.left + 280, cY, { width: 55, align: 'right' });
    doc.text('Anomalies', doc.page.margins.left + 340, cY, { width: 70, align: 'right' });
    doc.text('Score', doc.page.margins.left + 420, cY, { width: 75, align: 'right' });
    doc.moveDown(0.4);

    doc.font('Helvetica').fontSize(8.5).fillColor('#0f172a');
    for (const col of inspection.columnProfiles) {
      ensureSpace(18);
      const y = doc.y;
      const anom =
        col.outlierCount + col.invalidCount + col.inconsistentCount + col.suspiciousCount;
      doc.text(col.name, doc.page.margins.left, y, { width: 135, ellipsis: true });
      doc.text(col.inferredType, doc.page.margins.left + 140, y, { width: 65 });
      doc.text(`${col.missingCount} (${col.missingPct}%)`, doc.page.margins.left + 210, y, {
        width: 65,
        align: 'right',
      });
      doc.text(String(col.uniqueCount), doc.page.margins.left + 280, y, {
        width: 55,
        align: 'right',
      });
      doc.text(String(anom), doc.page.margins.left + 340, y, { width: 70, align: 'right' });
      doc.text(`${col.qualityScore}/100`, doc.page.margins.left + 420, y, {
        width: 75,
        align: 'right',
      });
      doc.moveDown(0.35);
    }

    // Custom Validation Rules if any
    if (inspection.customRules && inspection.customRules.length > 0) {
      drawSectionTitle(`Custom Validation Rules (${inspection.customRules.length})`);
      doc.font('Helvetica').fontSize(8.5).fillColor('#0f172a');
      for (const rule of inspection.customRules) {
        ensureSpace(16);
        doc.text(
          `• ${rule.name} — Column "${rule.column}" (${rule.ruleType}, severity: ${rule.severity})`
        );
      }
    }

    // Applied Cleaning Audit Log
    if (inspection.cleaningAuditLog.length > 0) {
      drawSectionTitle('Applied Cleaning Audit Trail');
      doc.font('Helvetica').fontSize(8.5).fillColor('#0f172a');
      for (const entry of inspection.cleaningAuditLog) {
        ensureSpace(16);
        doc.text(
          `• ${entry.title} — Columns: ${entry.targetColumns.join(', ')} (${entry.rowsAffected} updated)`
        );
      }
    }

    // Explainable Problematic Row Samples
    drawSectionTitle(
      `Explainable Anomaly Samples (${Math.min(25, inspection.problematicRows.length)} of ${inspection.totalProblematicRows} flagged rows)`
    );
    if (inspection.problematicRows.length === 0) {
      doc.font('Helvetica').fontSize(9).fillColor('#15803d').text('No anomalies detected.');
    } else {
      for (const pr of inspection.problematicRows.slice(0, 25)) {
        ensureSpace(34);
        doc
          .font('Helvetica-Bold')
          .fontSize(8.5)
          .fillColor('#0f172a')
          .text(
            `Row #${pr.rowIndex + 1} · Severity: ${pr.highestSeverity.toUpperCase()} · Categories: ${pr.categories.join(', ')}`
          );
        doc.font('Helvetica').fontSize(8).fillColor('#334155');
        for (const iss of pr.issues.slice(0, 4)) {
          ensureSpace(14);
          doc.text(
            `   - [${iss.column}] ${iss.reason}${iss.algorithm ? ` (${iss.algorithm})` : ''}`
          );
        }
        doc.moveDown(0.25);
      }
    }

    doc.end();
  });
}
