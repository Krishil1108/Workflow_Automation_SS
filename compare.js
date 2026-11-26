import path from 'path';
import readline from 'readline';
import { fileURLToPath } from 'url';
import { logger } from './utils/logger.js';
import { REPORTS_DIR } from './config/settings.js';
import {
  listAvailableReports,
  findMasterReportPath,
  loadMasterReport,
  loadAuditReport,
  compareMasterWithActual,
  compareTwoAudits,
  generateDateWiseComparison,
  ComparisonReporter,
} from './reports/index.js';

function ask(rl, question) {
  return new Promise((resolve) => rl.question(question, resolve));
}

function getTimestamp() {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}_${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
}

export async function runMasterComparison(actualReportPath = null, masterReportPath = null) {
  const resolvedMasterPath = masterReportPath || findMasterReportPath(REPORTS_DIR);
  if (!resolvedMasterPath) {
    throw new Error(`Master file not found in ${REPORTS_DIR} (expected Instaworkflows_Roles&Permissions.xlsx).`);
  }

  let resolvedActualPath = actualReportPath;
  if (!resolvedActualPath) {
    const reports = listAvailableReports(REPORTS_DIR);
    if (reports.length === 0) {
      throw new Error(`No audit reports found in ${REPORTS_DIR} to compare against master.`);
    }
    resolvedActualPath = reports[reports.length - 1].filePath;
  }

  logger.info(`Loading Master file: ${resolvedMasterPath}`);
  const masterAudit = await loadMasterReport(resolvedMasterPath);

  logger.info(`Loading Actual software audit report: ${resolvedActualPath}`);
  const actualAudit = await loadAuditReport(resolvedActualPath);

  logger.info('Comparing Master file roles & permissions against Actual software data...');
  const masterDiff = compareMasterWithActual(masterAudit, actualAudit);

  const safeActualDate = (actualAudit.auditDate || 'actual').replace(/[^a-zA-Z0-9-]/g, '');
  const outFileName = `Master_vs_Actual_Comparison_${safeActualDate}_${getTimestamp()}.xlsx`;
  const outputPath = path.join(REPORTS_DIR, outFileName);

  const reporter = new ComparisonReporter();
  await reporter.generateMasterComparisonReport(masterDiff, outputPath);

  printMasterComparisonSummary(masterDiff, outputPath);
  return { outputPath, masterDiff };
}

function printMasterComparisonSummary(masterDiff, outputPath) {
  const s = masterDiff.stats;
  const actualDate = masterDiff.actualAudit?.auditDate || 'Today';

  console.log('\n======================================================================');
  console.log('         MASTER FILE vs ACTUAL SOFTWARE COMPARISON SUMMARY');
  console.log('======================================================================');
  console.log(`  Master File              : ${masterDiff.masterAudit?.fileName}`);
  console.log(`  Actual Audit Date (X)    : ${actualDate} (${masterDiff.actualAudit?.fileName})`);
  console.log(`  Result                   : ${masterDiff.hasChanges ? `CHANGES DETECTED (${s.totalChangesCount} differences)` : 'NO CHANGES FOUND (ALL GREEN - 100% MATCH)'}`);
  console.log(`  Roles Compared           : ${s.totalRoles} (${s.rolesMatched} Same, ${s.rolesChanged} Changed)`);
  console.log(`  Permissions Compared     : ${s.totalRowsCompared} (${s.matchedRows} Same, ${s.changedRows} Changed, ${s.addedRows} Added, ${s.removedRows} Removed)`);
  console.log('----------------------------------------------------------------------');

  for (const rs of masterDiff.roleSummaries) {
    const tag = rs.status === 'SAME' ? 'SAME (GREEN)' : rs.status;
    console.log(`  - ${rs.roleName.padEnd(25)} : ${tag} | Same: ${rs.matchedCount}, Changed: ${rs.changedCount}, Added: ${rs.addedCount}, Removed: ${rs.removedCount}`);
  }

  if (masterDiff.hasChanges && masterDiff.changedRows.length > 0) {
    console.log('----------------------------------------------------------------------');
    console.log('  Highlighted Differences (first 20):');
    const limit = Math.min(masterDiff.changedRows.length, 20);
    for (let i = 0; i < limit; i++) {
      const c = masterDiff.changedRows[i];
      console.log(`    * [${c.roleName}] ${c.permissionName} (${c.changeType}) -> ${c.changeDetails}`);
    }
    if (masterDiff.changedRows.length > limit) {
      console.log(`    ... and ${masterDiff.changedRows.length - limit} more differences in the Excel workbook.`);
    }
  }

  console.log('======================================================================');
  console.log('  Master Comparison Excel generated at:');
  console.log(`  file://${outputPath.replace(/\\/g, '/')}`);
  console.log('======================================================================\n');
}

export async function runDateWiseComparison(reportFileList = null) {
  const reports = reportFileList || listAvailableReports(REPORTS_DIR);
  if (reports.length === 0) {
    throw new Error(`No reports found in: ${REPORTS_DIR}`);
  }

  logger.info(`Loading ${reports.length} audit reports across all dates...`);
  const loadedAudits = [];
  for (const item of reports) {
    loadedAudits.push(await loadAuditReport(item.filePath));
  }

  logger.info("Computing all-days role and permission comparison...");
  const dateWiseData = generateDateWiseComparison(loadedAudits);

  const masterPath = path.join(REPORTS_DIR, 'all_days_permission_comparison.xlsx');
  const timestampedPath = path.join(REPORTS_DIR, `datewise_permission_changes_${getTimestamp()}.xlsx`);

  const reporter = new ComparisonReporter();
  await reporter.generateDateWiseReport(dateWiseData, masterPath);
  await reporter.generateDateWiseReport(dateWiseData, timestampedPath);

  printAutomatedTerminalSummary(dateWiseData, masterPath);
  return { outputPath: masterPath, dateWiseData };
}

export async function runPairComparison(reportPathA, reportPathB) {
  logger.info(`Loading file 1: ${reportPathA}`);
  const auditA = await loadAuditReport(reportPathA);

  logger.info(`Loading file 2: ${reportPathB}`);
  const auditB = await loadAuditReport(reportPathB);

  logger.info("Comparing permissions between selected files...");
  const diffData = compareTwoAudits(auditA, auditB);

  const safeDayA = (auditA.auditDate || 'day1').replace(/[^a-zA-Z0-9]/g, '');
  const safeDayB = (auditB.auditDate || 'day2').replace(/[^a-zA-Z0-9]/g, '');
  const outFileName = `comparison_report_${safeDayA}_vs_${safeDayB}_${getTimestamp()}.xlsx`;
  const outputPath = path.join(REPORTS_DIR, outFileName);

  const reporter = new ComparisonReporter();
  await reporter.generatePairComparisonReport(diffData, outputPath);

  printAutomatedTerminalSummary(diffData.dateWiseData, outputPath);
  return { outputPath, diffData };
}

export async function runGeneralLedger(reportFileList = null) {
  return runDateWiseComparison(reportFileList);
}

function printAutomatedTerminalSummary(data, outputPath) {
  console.log('\n======================================================================');
  console.log('              AUTOMATED DATE-WISE PERMISSION CHANGE SUMMARY');
  console.log('======================================================================');
  console.log(`  Total Dates Evaluated    : ${data.stats.totalDates}`);
  console.log(`  Roles Audited            : ${data.stats.totalRoles}`);
  console.log(`  Total Unique Permissions : ${data.stats.totalPermissions}`);
  console.log(`  Total Changes Detected   : ${data.stats.totalChangesCount}`);
  console.log('======================================================================\n');

  for (const t of data.timelineSummary) {
    console.log('----------------------------------------------------------------------');
    console.log(`DATE: ${t.changeDate} (${t.fileName})`);
    console.log('----------------------------------------------------------------------');
    console.log(`  Summary: Added: ${t.added} | Removed: ${t.removed} | Modified: ${t.modified}`);

    if (t.status === 'BASELINE') {
      console.log('  Result : Baseline audit initialized (0 prior records).');
      console.log('');
      continue;
    }

    if (t.added === 0 && t.removed === 0 && t.modified === 0) {
      console.log('  Result : No changes found for this date.');
      console.log('');
      continue;
    }

    console.log('  Affected Roles & Permission Changes:');
    const roleGroups = new Map();
    for (const c of t.changes || []) {
      if (!roleGroups.has(c.roleName)) roleGroups.set(c.roleName, []);
      roleGroups.get(c.roleName).push(c);
    }

    for (const [role, changes] of roleGroups.entries()) {
      console.log(`\n    • Role: ${role} (${changes.length} change${changes.length > 1 ? 's' : ''})`);
      const limit = Math.min(changes.length, 10);
      for (let i = 0; i < limit; i++) {
        const item = changes[i];
        console.log(`      - [${item.changeType}] "${item.permissionName}" (${item.path})`);
        console.log(`        Details : ${item.details}`);
        if (item.previousRights !== '-' || item.newRights !== '-') {
          console.log(`        Rights  : [Previous: ${item.previousRights}] -> [New: ${item.newRights}]`);
        }
      }
      if (changes.length > limit) {
        console.log(`      ... and ${changes.length - limit} more permissions modified under '${role}'`);
      }
    }
    console.log('');
  }

  console.log('======================================================================');
  console.log(`Excel Comparison Report generated at:`);
  console.log(`  file://${outputPath.replace(/\\/g, '/')}`);
  console.log('======================================================================\n');
}

async function main() {
  const args = process.argv.slice(2);

  if (args.includes('--master')) {
    const idx = args.indexOf('--master');
    const targetArg = args[idx + 1] && !args[idx + 1].startsWith('-') ? path.resolve(args[idx + 1]) : null;
    await runMasterComparison(targetArg);
    return;
  }

  const reports = listAvailableReports(REPORTS_DIR);

  if (reports.length === 0) {
    console.error(`No Excel reports found in ${REPORTS_DIR}.`);
    process.exit(1);
  }

  if (args.includes('--latest')) {
    if (reports.length < 2) {
      await runMasterComparison(reports[reports.length - 1].filePath);
    } else {
      await runPairComparison(reports[reports.length - 2].filePath, reports[reports.length - 1].filePath);
    }
    return;
  }

  if (args.includes('--ledger') || args.includes('--all')) {
    await runDateWiseComparison(reports);
    if (args.includes('--all')) {
      await runMasterComparison(reports[reports.length - 1].filePath);
    }
    return;
  }

  if (args.length >= 2 && !args[0].startsWith('-')) {
    const pickFile = (arg) => {
      const num = parseInt(arg, 10);
      if (!isNaN(num) && num >= 1 && num <= reports.length) {
        return reports[num - 1].filePath;
      }
      const match = reports.find((r) => r.fileName.includes(arg) || r.filePath.includes(arg));
      return match ? match.filePath : path.resolve(arg);
    };

    const fileA = pickFile(args[0]);
    const fileB = pickFile(args[1]);
    await runPairComparison(fileA, fileB);
    return;
  }

  if (args.includes('--pair')) {
    console.log('\n===============================================================');
    console.log('SELECT TWO REPORTS TO COMPARE');
    console.log('===============================================================');
    reports.forEach((r, idx) => {
      console.log(`  [${idx + 1}] ${r.fileName}  (${r.dateStr})`);
    });
    console.log('---------------------------------------------------------------');

    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    try {
      const input1 = await ask(rl, `Enter first file number [1-${reports.length}] (default: ${reports.length - 1}): `);
      const num1 = input1.trim() ? parseInt(input1.trim(), 10) : reports.length - 1;
      const idx1 = (num1 >= 1 && num1 <= reports.length) ? num1 - 1 : reports.length - 2;

      const input2 = await ask(rl, `Enter second file number [1-${reports.length}] (default: ${reports.length}): `);
      const num2 = input2.trim() ? parseInt(input2.trim(), 10) : reports.length;
      const idx2 = (num2 >= 1 && num2 <= reports.length) ? num2 - 1 : reports.length - 1;

      await runPairComparison(reports[idx1].filePath, reports[idx2].filePath);
    } finally {
      rl.close();
    }
    return;
  }

  await runMasterComparison(reports[reports.length - 1].filePath);
}

const isDirectExecution = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isDirectExecution) {
  main().catch((err) => {
    logger.critical(`Error running comparison: ${err.message}`);
    console.error(err);
    process.exit(1);
  });
}

export default {
  runMasterComparison,
  runDateWiseComparison,
  runPairComparison,
  runGeneralLedger,
};
