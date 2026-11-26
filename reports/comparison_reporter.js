import ExcelJS from 'exceljs';
import fs from 'fs';
import path from 'path';
import { logger } from '../utils/logger.js';
import { sanitizeSheetName } from './excel_reporter.js';

const FILLS = {
  HEADER_DARK: { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F4E78' } },
  HEADER_GREEN: { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1B5E20' } },
  BANNER_GREEN: { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E7E34' } },
  BANNER_ALERT: { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFB71C1C' } },
  GREEN_SOFT: { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE8F5E9' } },
  GREEN_BADGE: { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFC8E6C9' } },
  RED_SOFT: { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8D7DA' } },
  AMBER_SOFT: { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFF8E1' } },
  AMBER_CELL: { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFD54F' } },
  BLUE_ADDED: { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFD1ECF1' } },
  META_LABEL: { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF2F4F8' } },
};

const FONTS = {
  BANNER: { bold: true, color: { argb: 'FFFFFFFF' }, size: 12 },
  HEADER: { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 },
  GREEN_BOLD: { bold: true, color: { argb: 'FF1B5E20' }, size: 10 },
  GREEN_TEXT: { color: { argb: 'FF1B5E20' }, size: 10 },
  RED_BOLD: { bold: true, color: { argb: 'FF721C24' }, size: 10 },
  AMBER_BOLD: { bold: true, color: { argb: 'FF7A4F01' }, size: 10 },
  BLUE_BOLD: { bold: true, color: { argb: 'FF0C5460' }, size: 10 },
  BOLD: { bold: true, size: 10 },
};

const THIN_BORDER = {
  top: { style: 'thin', color: { argb: 'FFD0D7DE' } },
  bottom: { style: 'thin', color: { argb: 'FFD0D7DE' } },
  left: { style: 'thin', color: { argb: 'FFD0D7DE' } },
  right: { style: 'thin', color: { argb: 'FFD0D7DE' } },
};

function styleRowCells(row, fill, font = null, centerFromCol = 2) {
  row.eachCell({ includeEmpty: true }, (cell, colNumber) => {
    if (fill) cell.fill = fill;
    if (font) cell.font = font;
    cell.border = THIN_BORDER;
    cell.alignment = {
      vertical: 'middle',
      horizontal: colNumber >= centerFromCol ? 'center' : 'left',
      wrapText: true,
    };
  });
}

function styleBannerRow(ws, lastColLetter, text, isGreen) {
  const row = ws.addRow([text]);
  ws.mergeCells(`A${row.number}:${lastColLetter}${row.number}`);
  row.height = 28;
  const cell = row.getCell(1);
  cell.fill = isGreen ? FILLS.BANNER_GREEN : FILLS.BANNER_ALERT;
  cell.font = FONTS.BANNER;
  cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
  return row;
}

function styleHeaderRow(row, isAllGreen = false) {
  row.height = 24;
  row.eachCell((cell) => {
    cell.fill = isAllGreen ? FILLS.HEADER_GREEN : FILLS.HEADER_DARK;
    cell.font = FONTS.HEADER;
    cell.border = THIN_BORDER;
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
  });
}

function autoFitColumns(ws, minWidth = 10, maxWidth = 48) {
  ws.columns.forEach((column) => {
    let maxLen = minWidth;
    column.eachCell({ includeEmpty: false }, (cell) => {
      if (cell.isMerged && cell.address !== cell.master?.address) return;
      if (cell.row === 1) return; // skip full-width merged banner
      const val = cell.value == null ? '' : String(cell.value);
      for (const line of val.split('\n')) {
        if (line.length + 3 > maxLen) {
          maxLen = line.length + 3;
        }
      }
    });
    column.width = Math.min(Math.max(maxLen, minWidth), maxWidth);
  });
}

function applyMasterDiffRowStyling(row, item, allGreenMode, colOffsets) {
  // colOffsets: { pathMaster, pathActual, vM, vA, cM, cA, uM, uA, dM, dA, status, details }
  if (allGreenMode || item.rowStatus === 'SAME') {
    styleRowCells(row, FILLS.GREEN_SOFT, FONTS.GREEN_TEXT, 4);
    const statusCell = row.getCell(colOffsets.status);
    statusCell.fill = FILLS.GREEN_BADGE;
    statusCell.font = FONTS.GREEN_BOLD;
    return;
  }

  if (item.rowStatus === 'ADDED') {
    styleRowCells(row, FILLS.BLUE_ADDED, FONTS.BLUE_BOLD, 4);
    return;
  }

  if (item.rowStatus === 'REMOVED') {
    styleRowCells(row, FILLS.RED_SOFT, FONTS.RED_BOLD, 4);
    return;
  }

  // CHANGED: amber soft base, then highlight exact differing cell pairs in bright amber/gold
  styleRowCells(row, FILLS.AMBER_SOFT, null, 4);

  const highlightPair = (c1, c2) => {
    for (const colIdx of [c1, c2]) {
      const cell = row.getCell(colIdx);
      cell.fill = FILLS.AMBER_CELL;
      cell.font = FONTS.AMBER_BOLD;
    }
  };

  if (item.nameChanged && colOffsets.permName) {
    const cell = row.getCell(colOffsets.permName);
    cell.fill = FILLS.AMBER_CELL;
    cell.font = FONTS.AMBER_BOLD;
  }
  if (item.pathChanged) highlightPair(colOffsets.pathMaster, colOffsets.pathActual);
  if (item.viewChanged) highlightPair(colOffsets.vM, colOffsets.vA);
  if (item.createChanged) highlightPair(colOffsets.cM, colOffsets.cA);
  if (item.updateChanged) highlightPair(colOffsets.uM, colOffsets.uA);
  if (item.deleteChanged) highlightPair(colOffsets.dM, colOffsets.dA);

  const statusCell = row.getCell(colOffsets.status);
  statusCell.fill = FILLS.RED_SOFT;
  statusCell.font = FONTS.RED_BOLD;

  const detailCell = row.getCell(colOffsets.details);
  detailCell.font = FONTS.RED_BOLD;
}

export class ComparisonReporter {
  async generateMasterComparisonReport(masterDiff, outputPath) {
    const outDir = path.dirname(outputPath);
    if (!fs.existsSync(outDir)) {
      fs.mkdirSync(outDir, { recursive: true });
    }

    const allGreen = !masterDiff.hasChanges;
    const actualDate = masterDiff.actualAudit?.auditDate || 'Today';
    const masterFile = masterDiff.masterAudit?.fileName || 'Instaworkflows_Roles&Permissions.xlsx';
    const stats = masterDiff.stats;

    logger.info(`Generating Master vs Actual Comparison Report at: ${outputPath}`);

    const wb = new ExcelJS.Workbook();
    wb.creator = 'Instaworkflows Role Audit';
    wb.created = new Date();

    // 1. Comparison Summary Sheet
    const sumWs = wb.addWorksheet('Comparison Summary');
    const bannerText = allGreen
      ? `NO CHANGES FOUND — Master File & ${actualDate} Software Data Are Identical (100% Match)`
      : `CHANGES DETECTED — ${stats.totalChangesCount} Difference(s) Found Between Master File & ${actualDate} Software Data`;
    styleBannerRow(sumWs, 'J', bannerText, allGreen);

    const metaRows = [
      ['Master File', masterFile, 'Master Modified Date', masterDiff.masterAudit?.auditDate || '-'],
      ['Software Audit Date (X)', actualDate, 'Software Audit Source', masterDiff.actualAudit?.fileName || 'Live Run'],
      ['Comparison Timestamp', masterDiff.actualAudit?.timestamp || new Date().toISOString(), 'Overall Result', allGreen ? 'SAME (NO CHANGES FOUND)' : `CHANGES FOUND (${stats.totalChangesCount})`],
      ['Total Roles Compared', stats.totalRoles, 'Roles Same / Changed', `${stats.rolesMatched} Same / ${stats.rolesChanged} Changed`],
      ['Total Permissions Compared', stats.totalRowsCompared, 'Matched / Changed / Added / Removed', `${stats.matchedRows} Same / ${stats.changedRows} Changed / ${stats.addedRows} Added / ${stats.removedRows} Removed`],
    ];

    for (const m of metaRows) {
      const r = sumWs.addRow(m);
      r.getCell(1).fill = FILLS.META_LABEL;
      r.getCell(1).font = FONTS.BOLD;
      r.getCell(3).fill = FILLS.META_LABEL;
      r.getCell(3).font = FONTS.BOLD;
      for (let c = 1; c <= 4; c++) {
        r.getCell(c).border = THIN_BORDER;
      }
      if (allGreen) {
        r.getCell(2).fill = FILLS.GREEN_SOFT;
        r.getCell(4).fill = FILLS.GREEN_SOFT;
        r.getCell(4).font = FONTS.GREEN_BOLD;
      } else if (m[2] === 'Overall Result') {
        r.getCell(4).fill = FILLS.RED_SOFT;
        r.getCell(4).font = FONTS.RED_BOLD;
      }
    }

    sumWs.addRow([]);

    const summaryHeaders = [
      'Role Name',
      'Master Perms',
      'Actual Perms',
      'Master Rights',
      'Actual Rights',
      'Rights Delta',
      'Same Rows',
      'Changed Rows',
      'Added / Removed',
      'Status',
    ];
    const sumHeaderRow = sumWs.addRow(summaryHeaders);
    styleHeaderRow(sumHeaderRow, allGreen);
    sumWs.views = [{ state: 'frozen', ySplit: sumHeaderRow.number }];

    for (const rs of masterDiff.roleSummaries) {
      const r = sumWs.addRow([
        rs.roleName,
        rs.masterPerms,
        rs.actualPerms,
        rs.masterRights,
        rs.actualRights,
        rs.rightsDelta,
        rs.matchedCount,
        rs.changedCount,
        `${rs.addedCount} / ${rs.removedCount}`,
        rs.status === 'SAME' ? 'SAME (MATCH)' : rs.status,
      ]);

      if (allGreen || rs.status === 'SAME') {
        styleRowCells(r, FILLS.GREEN_SOFT, FONTS.GREEN_TEXT, 2);
        r.getCell(10).fill = FILLS.GREEN_BADGE;
        r.getCell(10).font = FONTS.GREEN_BOLD;
      } else if (rs.status === 'ROLE_ADDED') {
        styleRowCells(r, FILLS.BLUE_ADDED, FONTS.BLUE_BOLD, 2);
      } else if (rs.status === 'ROLE_REMOVED') {
        styleRowCells(r, FILLS.RED_SOFT, FONTS.RED_BOLD, 2);
      } else {
        styleRowCells(r, FILLS.AMBER_SOFT, null, 2);
        r.getCell(8).fill = FILLS.AMBER_CELL;
        r.getCell(8).font = FONTS.AMBER_BOLD;
        r.getCell(10).fill = FILLS.RED_SOFT;
        r.getCell(10).font = FONTS.RED_BOLD;
      }
    }
    autoFitColumns(sumWs, 13, 42);

    // 2. Changes Highlighted Sheet
    const diffWs = wb.addWorksheet('Changes Highlighted');
    const diffBanner = allGreen
      ? `NO CHANGES FOUND — Master File & ${actualDate} Software Data Are 100% Same`
      : `HIGHLIGHTED CHANGES — Master File vs ${actualDate} Software Data (${masterDiff.changedRows.length} Difference(s))`;
    styleBannerRow(diffWs, 'P', diffBanner, allGreen);

    const diffHeaders = [
      'Role',
      '#',
      'Permission Name',
      'Change Type',
      'Master Path',
      'Actual Path',
      'Master View',
      'Actual View',
      'Master Create',
      'Actual Create',
      'Master Update',
      'Actual Update',
      'Master Delete',
      'Actual Delete',
      'Status',
      'Change Details',
    ];
    const diffHeaderRow = diffWs.addRow(diffHeaders);
    styleHeaderRow(diffHeaderRow, allGreen);
    diffWs.views = [{ state: 'frozen', ySplit: 2 }];

    if (allGreen || masterDiff.changedRows.length === 0) {
      const okRow = diffWs.addRow([
        `ALL ${stats.totalRoles} ROLES MATCH`,
        '-',
        `All ${stats.matchedRows} permission records are identical between Master File and ${actualDate} software data.`,
        'SAME',
        '-', '-', '-', '-', '-', '-', '-', '-', '-', '-',
        'SAME (ALL GREEN)',
        'No changes found',
      ]);
      styleRowCells(okRow, FILLS.GREEN_SOFT, FONTS.GREEN_BOLD, 2);
    } else {
      for (const item of masterDiff.changedRows) {
        const r = diffWs.addRow([
          item.roleName,
          item.seq,
          item.permissionName,
          item.changeType,
          item.masterPath,
          item.actualPath,
          item.masterView,
          item.actualView,
          item.masterCreate,
          item.actualCreate,
          item.masterUpdate,
          item.actualUpdate,
          item.masterDelete,
          item.actualDelete,
          item.rowStatus,
          item.changeDetails,
        ]);
        applyMasterDiffRowStyling(r, item, false, {
          permName: 3,
          pathMaster: 5,
          pathActual: 6,
          vM: 7,
          vA: 8,
          cM: 9,
          cA: 10,
          uM: 11,
          uA: 12,
          dM: 13,
          dA: 14,
          status: 15,
          details: 16,
        });
      }
    }
    autoFitColumns(diffWs, 10, 48);

    // 3. Master vs Actual (All) Sheet
    const allWs = wb.addWorksheet('Master vs Actual (All)');
    styleBannerRow(allWs, 'O', bannerText, allGreen);

    const allHeaders = [
      'Role',
      '#',
      'Permission Name',
      'Master Path',
      'Actual Path',
      'Master View',
      'Actual View',
      'Master Create',
      'Actual Create',
      'Master Update',
      'Actual Update',
      'Master Delete',
      'Actual Delete',
      'Status',
      'Change Details',
    ];
    const allHeaderRow = allWs.addRow(allHeaders);
    styleHeaderRow(allHeaderRow, allGreen);
    allWs.views = [{ state: 'frozen', xSplit: 3, ySplit: 2 }];

    const fullOffsets = {
      permName: 3,
      pathMaster: 4,
      pathActual: 5,
      vM: 6,
      vA: 7,
      cM: 8,
      cA: 9,
      uM: 10,
      uA: 11,
      dM: 12,
      dA: 13,
      status: 14,
      details: 15,
    };

    for (const item of masterDiff.allRows) {
      const r = allWs.addRow([
        item.roleName,
        item.seq,
        item.permissionName,
        item.masterPath,
        item.actualPath,
        item.masterView,
        item.actualView,
        item.masterCreate,
        item.actualCreate,
        item.masterUpdate,
        item.actualUpdate,
        item.masterDelete,
        item.actualDelete,
        item.rowStatus,
        item.changeDetails,
      ]);
      applyMasterDiffRowStyling(r, item, allGreen, fullOffsets);
    }
    autoFitColumns(allWs, 10, 48);

    // 4. Per-role comparison sheets
    const usedNames = new Set(wb.worksheets.map((s) => s.name.toLowerCase()));
    for (const rs of masterDiff.roleSummaries) {
      let sheetName = sanitizeSheetName(rs.roleName);
      let suffix = 1;
      while (usedNames.has(sheetName.toLowerCase())) {
        const tag = `_${suffix++}`;
        sheetName = `${sanitizeSheetName(rs.roleName).slice(0, 31 - tag.length)}${tag}`;
      }
      usedNames.add(sheetName.toLowerCase());

      const roleAllGreen = allGreen || rs.status === 'SAME';
      const roleBanner = roleAllGreen
        ? `${rs.roleName} — NO CHANGES FOUND (Master & ${actualDate} Data Same)`
        : `${rs.roleName} — CHANGES DETECTED (Changed: ${rs.changedCount}, Added: ${rs.addedCount}, Removed: ${rs.removedCount})`;

      const rWs = wb.addWorksheet(sheetName);
      styleBannerRow(rWs, 'N', roleBanner, roleAllGreen);

      const roleHeaders = [
        '#',
        'Permission Name',
        'Master Path',
        'Actual Path',
        'Master View',
        'Actual View',
        'Master Create',
        'Actual Create',
        'Master Update',
        'Actual Update',
        'Master Delete',
        'Actual Delete',
        'Status',
        'Change Details',
      ];
      const rHeaderRow = rWs.addRow(roleHeaders);
      styleHeaderRow(rHeaderRow, roleAllGreen);
      rWs.views = [{ state: 'frozen', xSplit: 2, ySplit: 2 }];

      const roleOffsets = {
        permName: 2,
        pathMaster: 3,
        pathActual: 4,
        vM: 5,
        vA: 6,
        cM: 7,
        cA: 8,
        uM: 9,
        uA: 10,
        dM: 11,
        dA: 12,
        status: 13,
        details: 14,
      };

      for (const item of rs.rows) {
        const r = rWs.addRow([
          item.seq,
          item.permissionName,
          item.masterPath,
          item.actualPath,
          item.masterView,
          item.actualView,
          item.masterCreate,
          item.actualCreate,
          item.masterUpdate,
          item.actualUpdate,
          item.masterDelete,
          item.actualDelete,
          item.rowStatus,
          item.changeDetails,
        ]);
        applyMasterDiffRowStyling(r, item, roleAllGreen, roleOffsets);
      }
      autoFitColumns(rWs, 10, 48);
    }

    await wb.xlsx.writeFile(outputPath);
    logger.info(`Master vs Actual Comparison Report saved: ${outputPath}`);
    return outputPath;
  }

  async generatePairComparisonReport(diffData, outputPath) {
    const outDir = path.dirname(outputPath);
    if (!fs.existsSync(outDir)) {
      fs.mkdirSync(outDir, { recursive: true });
    }

    logger.info(`Generating Consolidated All-Days Comparison Report at: ${outputPath}`);
    const wb = new ExcelJS.Workbook();
    wb.creator = 'Instaworkflows Role Audit';
    wb.created = new Date();

    const dateA = diffData.auditA?.auditDate || 'Day 1';
    const dateB = diffData.auditB?.auditDate || 'Day 2';
    const noChanges = (diffData.stats?.totalChanges || 0) === 0;

    // 1. Change Summary
    const sumWs = wb.addWorksheet('Change Summary');
    styleBannerRow(
      sumWs,
      'F',
      noChanges
        ? `NO CHANGES FOUND (${dateA} vs ${dateB})`
        : `PERMISSION COMPARISON SUMMARY (${dateA} vs ${dateB})`,
      noChanges
    );
    const sumHeader = sumWs.addRow(['Metric', 'Value', 'Date A', 'Date B', 'Total Changes', 'Status']);
    styleHeaderRow(sumHeader, noChanges);
    const sRow = sumWs.addRow([
      'Total Roles Audited',
      diffData.stats.totalRoles,
      dateA,
      dateB,
      diffData.stats.totalChanges,
      noChanges ? 'IDENTICAL' : 'CHANGES DETECTED',
    ]);
    styleRowCells(sRow, noChanges ? FILLS.GREEN_SOFT : FILLS.AMBER_SOFT, noChanges ? FONTS.GREEN_BOLD : FONTS.AMBER_BOLD, 2);
    autoFitColumns(sumWs, 14, 42);

    // 2. Role-wise Changes
    const roleWs = wb.addWorksheet('Role-wise Changes');
    const rHeader = roleWs.addRow([
      'Role Name',
      `${dateA} Perms`,
      `${dateB} Perms`,
      'Perms Delta',
      `${dateA} Rights`,
      `${dateB} Rights`,
      'Rights Delta',
      'Added',
      'Removed',
      'Modified',
      'Unchanged',
      'Verdict',
    ]);
    styleHeaderRow(rHeader, noChanges);
    for (const sd of diffData.summaryDiffs || []) {
      const r = roleWs.addRow([
        sd.roleName,
        sd.day1Perms,
        sd.day2Perms,
        sd.permsDelta,
        sd.day1Rights,
        sd.day2Rights,
        sd.rightsDelta,
        sd.added,
        sd.removed,
        sd.modified,
        sd.unchanged,
        sd.verdict,
      ]);
      const isSame = sd.verdict === 'IDENTICAL';
      styleRowCells(r, isSame ? FILLS.GREEN_SOFT : FILLS.AMBER_SOFT, isSame ? FONTS.GREEN_TEXT : null, 2);
    }
    autoFitColumns(roleWs, 12, 36);

    // 3. Change History
    const histWs = wb.addWorksheet('Change History');
    const hHeader = histWs.addRow([
      'Role Name',
      'Permission Name',
      'Path',
      'Change Type',
      'Previous Rights',
      'New Rights',
      'Details',
      'Risk Change',
    ]);
    styleHeaderRow(hHeader, noChanges);
    if ((diffData.detailedChanges || []).length === 0) {
      const r = histWs.addRow(['ALL ROLES', '-', '-', 'IDENTICAL', '-', '-', 'No changes detected', 'None']);
      styleRowCells(r, FILLS.GREEN_SOFT, FONTS.GREEN_BOLD, 2);
    } else {
      for (const c of diffData.detailedChanges) {
        const r = histWs.addRow([
          c.roleName,
          c.permissionName,
          c.path,
          c.changeType,
          c.previousRights,
          c.newRights,
          c.details,
          c.riskChange,
        ]);
        const fill = c.changeType === 'ADDED' ? FILLS.BLUE_ADDED : c.changeType === 'REMOVED' ? FILLS.RED_SOFT : FILLS.AMBER_SOFT;
        styleRowCells(r, fill, null, 4);
      }
    }
    autoFitColumns(histWs, 12, 46);

    // 4. All Roles & Permissions
    const allWs = wb.addWorksheet('All Roles & Permissions');
    const ledger = diffData.dateWiseData?.ledgerData || { dates: [dateA, dateB], permissionsLedger: [] };
    const aHeader = allWs.addRow(['Role Name', 'Permission Name', 'Path', ...(ledger.dates || []), 'Trend']);
    styleHeaderRow(aHeader, noChanges);
    for (const item of ledger.permissionsLedger || []) {
      const r = allWs.addRow([item.roleName, item.permissionName, item.path, ...(item.rightsByDate || []), item.trend]);
      const isStable = item.trend === 'STABLE';
      styleRowCells(r, isStable ? FILLS.GREEN_SOFT : FILLS.AMBER_SOFT, isStable ? FONTS.GREEN_TEXT : FONTS.AMBER_BOLD, 4);
    }
    autoFitColumns(allWs, 12, 44);

    await wb.xlsx.writeFile(outputPath);
    logger.info(`Comparison Report saved: ${outputPath}`);
    return outputPath;
  }

  async generateGeneralLedgerReport(ledgerData, outputPath) {
    const outDir = path.dirname(outputPath);
    if (!fs.existsSync(outDir)) {
      fs.mkdirSync(outDir, { recursive: true });
    }

    logger.info(`Generating Consolidated All-Days Comparison Report at: ${outputPath}`);
    const wb = new ExcelJS.Workbook();
    wb.creator = 'Instaworkflows Role Audit';
    wb.created = new Date();

    const dates = ledgerData.dates || [];

    // 1. Change Summary
    const sumWs = wb.addWorksheet('Change Summary');
    const sumHeader = sumWs.addRow(['Audit Date', 'Report File', 'Total Roles', 'Total Perms', 'Total Rights', 'Pass Roles', 'Fail Roles']);
    styleHeaderRow(sumHeader);
    for (const t of ledgerData.timeline || []) {
      sumWs.addRow([t.date, t.fileName, t.totalRoles, t.totalPerms, t.totalRights, t.passRoles, t.failRoles]);
    }
    autoFitColumns(sumWs, 14, 42);

    // 2. Role-wise Changes
    const roleWs = wb.addWorksheet('Role-wise Changes');
    const rHeader = roleWs.addRow(['Role Name', ...dates, 'Baseline', 'Latest', 'Delta', 'Trend']);
    styleHeaderRow(rHeader);
    for (const rt of ledgerData.roleTrend || []) {
      const r = roleWs.addRow([rt.roleName, ...(rt.rightsPerDate || []), rt.baseline, rt.latest, rt.delta, rt.trend]);
      const isStable = rt.trend === 'STABLE';
      styleRowCells(r, isStable ? FILLS.GREEN_SOFT : FILLS.AMBER_SOFT, isStable ? FONTS.GREEN_TEXT : FONTS.AMBER_BOLD, 2);
    }
    autoFitColumns(roleWs, 12, 36);

    // 3. Change History
    const histWs = wb.addWorksheet('Change History');
    const hHeader = histWs.addRow(['Role Name', 'Permission Name', 'Path', ...dates, 'Trend']);
    styleHeaderRow(hHeader);
    for (const item of (ledgerData.permissionsLedger || []).filter((p) => p.trend !== 'STABLE')) {
      const r = histWs.addRow([item.roleName, item.permissionName, item.path, ...(item.rightsByDate || []), item.trend]);
      styleRowCells(r, FILLS.AMBER_SOFT, null, 4);
    }
    autoFitColumns(histWs, 12, 44);

    // 4. All Roles & Permissions
    const allWs = wb.addWorksheet('All Roles & Permissions');
    const aHeader = allWs.addRow(['Role Name', 'Permission Name', 'Path', ...dates, 'Trend']);
    styleHeaderRow(aHeader);
    for (const item of ledgerData.permissionsLedger || []) {
      const r = allWs.addRow([item.roleName, item.permissionName, item.path, ...(item.rightsByDate || []), item.trend]);
      const isStable = item.trend === 'STABLE';
      styleRowCells(r, isStable ? FILLS.GREEN_SOFT : FILLS.AMBER_SOFT, isStable ? FONTS.GREEN_TEXT : FONTS.AMBER_BOLD, 4);
    }
    autoFitColumns(allWs, 12, 44);

    await wb.xlsx.writeFile(outputPath);
    logger.info(`Comparison Report saved: ${outputPath}`);
    return outputPath;
  }

  async generateDateWiseReport(dateWiseData, outputPath) {
    const ledgerData = dateWiseData.ledgerData || { dates: [], timeline: [], roleTrend: [], permissionsLedger: [] };
    return this.generateGeneralLedgerReport(ledgerData, outputPath);
  }
}

export default ComparisonReporter;
