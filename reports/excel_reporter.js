import ExcelJS from 'exceljs';
import path from 'path';
import fs from 'fs';
import { logger } from '../utils/logger.js';

export function sanitizeSheetName(name) {
  const cleaned = String(name || 'Sheet')
    .replace(/[\\/*?:[\]]/g, '_')
    .trim();
  return (cleaned || 'Sheet').slice(0, 31);
}

function formatRightsShorthand(perm) {
  const parts = [];
  if (perm.view_checked || perm.viewChecked) parts.push('V');
  if (perm.create_checked || perm.createChecked) parts.push('C');
  if (perm.update_checked || perm.updateChecked) parts.push('U');
  if (perm.delete_checked || perm.deleteChecked) parts.push('D');
  return parts.length > 0 ? parts.join(', ') : '-';
}

function getRiskFlag(perm) {
  const hasDelete = Boolean(perm.has_delete ?? perm.hasDelete ?? perm.delete_checked ?? perm.deleteChecked);
  const inconsistentView = Boolean(perm.inconsistent_view ?? perm.inconsistentView);
  const hasNoRights = Boolean(perm.has_no_rights ?? perm.hasNoRights);

  if (hasDelete && inconsistentView) return 'High-Risk (Delete) + Inconsistent View';
  if (hasDelete) return 'High-Risk (Delete)';
  if (inconsistentView) return 'Inconsistent (No View)';
  if (hasNoRights) return 'No Rights';
  return 'Normal';
}

function styleHeaderRow(row, fillArgb = 'FF1F4E78', fontColorArgb = 'FFFFFFFF') {
  row.height = 24;
  row.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: fontColorArgb }, size: 11 };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: fillArgb } };
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FFD9D9D9' } },
      bottom: { style: 'thin', color: { argb: 'FFD9D9D9' } },
      left: { style: 'thin', color: { argb: 'FFD9D9D9' } },
      right: { style: 'thin', color: { argb: 'FFD9D9D9' } },
    };
  });
}

function autoFitColumns(worksheet, minWidth = 12, maxWidth = 55) {
  worksheet.columns.forEach((column) => {
    let maxLen = minWidth;
    column.eachCell({ includeEmpty: false }, (cell) => {
      const val = cell.value == null ? '' : String(cell.value);
      const lines = val.split('\n');
      for (const line of lines) {
        if (line.length + 3 > maxLen) {
          maxLen = line.length + 3;
        }
      }
    });
    column.width = Math.min(Math.max(maxLen, minWidth), maxWidth);
  });
}

export class ExcelReporter {
  constructor(outputPath) {
    this.outputPath = outputPath;
  }

  async generateReport(auditResults) {
    const outDir = path.dirname(this.outputPath);
    if (!fs.existsSync(outDir)) {
      fs.mkdirSync(outDir, { recursive: true });
    }

    logger.info(`Generating Excel audit report at: ${this.outputPath}`);
    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'Instaworkflows Role Audit';
    workbook.created = new Date();

    this._buildSummarySheet(workbook, auditResults);
    this._buildAllPermissionsSheet(workbook, auditResults);
    this._buildRoleSheets(workbook, auditResults);
    this._buildRoleComparisonSheet(workbook, auditResults);

    await workbook.xlsx.writeFile(this.outputPath);
    logger.info(`Excel report successfully generated: ${this.outputPath}`);
    return this.outputPath;
  }

  _buildSummarySheet(workbook, auditResults) {
    const ws = workbook.addWorksheet('Summary');
    const headers = [
      'Role Name',
      'Expected Perms',
      'Collected Perms',
      'Perms Match',
      'Header Selected',
      'Collected Rights',
      'Rights Match',
      'Validation Status',
    ];
    const headerRow = ws.addRow(headers);
    styleHeaderRow(headerRow);
    ws.views = [{ state: 'frozen', ySplit: 1 }];

    for (const item of auditResults) {
      const roleName = item.role_name || item.roleName || 'UNKNOWN';
      const headerSummary = item.header_summary || item.headerSummary || {};
      const permissions = item.permissions || [];

      const expectedPerms = headerSummary.total_permissions ?? 0;
      const collectedPerms = permissions.length;
      const permsMatch = expectedPerms > 0 ? collectedPerms === expectedPerms : true;

      const headerSelected = headerSummary.selected_count ?? 0;
      const collectedRights = permissions.reduce((acc, p) => {
        return acc +
          ((p.view_checked || p.viewChecked) ? 1 : 0) +
          ((p.create_checked || p.createChecked) ? 1 : 0) +
          ((p.update_checked || p.updateChecked) ? 1 : 0) +
          ((p.delete_checked || p.deleteChecked) ? 1 : 0);
      }, 0);
      const rightsMatch = headerSelected > 0 ? collectedRights === headerSelected : true;

      const status = item.status || (permsMatch && rightsMatch ? 'PASS' : 'FAIL');
      const row = ws.addRow([
        roleName,
        expectedPerms,
        collectedPerms,
        permsMatch ? 'PASS' : 'FAIL',
        headerSelected,
        collectedRights,
        rightsMatch ? 'PASS' : 'FAIL',
        status,
      ]);

      row.eachCell((cell, colNumber) => {
        cell.alignment = {
          vertical: 'middle',
          horizontal: colNumber === 1 ? 'left' : 'center',
        };
        if (colNumber === 4 || colNumber === 7 || colNumber === 8) {
          const val = String(cell.value);
          if (val === 'PASS') {
            cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFD4EDDA' } };
            cell.font = { bold: true, color: { argb: 'FF155724' } };
          } else {
            cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8D7DA' } };
            cell.font = { bold: true, color: { argb: 'FF721C24' } };
          }
        }
      });
    }

    autoFitColumns(ws, 14, 40);
  }

  _buildAllPermissionsSheet(workbook, auditResults) {
    const ws = workbook.addWorksheet('All Permissions');
    const headers = [
      'Role',
      'Permission Name',
      'Path',
      'View',
      'Create',
      'Update',
      'Delete',
      'Rights Granted',
      'Risk Flag',
    ];
    const headerRow = ws.addRow(headers);
    styleHeaderRow(headerRow);
    ws.views = [{ state: 'frozen', ySplit: 1 }];

    for (const item of auditResults) {
      const roleName = item.role_name || item.roleName || 'UNKNOWN';
      for (const perm of item.permissions || []) {
        const riskFlag = getRiskFlag(perm);
        const row = ws.addRow([
          roleName,
          perm.permission_name || perm.permissionName || '',
          perm.path || '',
          (perm.view_checked || perm.viewChecked) ? 'Yes' : 'No',
          (perm.create_checked || perm.createChecked) ? 'Yes' : 'No',
          (perm.update_checked || perm.updateChecked) ? 'Yes' : 'No',
          (perm.delete_checked || perm.deleteChecked) ? 'Yes' : 'No',
          perm.rights_granted || perm.rightsGranted || 'None',
          riskFlag,
        ]);

        if (riskFlag.includes('High-Risk')) {
          row.getCell(9).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8D7DA' } };
          row.getCell(9).font = { bold: true, color: { argb: 'FF721C24' } };
        } else if (riskFlag.includes('Inconsistent')) {
          row.getCell(9).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFF3CD' } };
          row.getCell(9).font = { bold: true, color: { argb: 'FF856404' } };
        }
      }
    }

    autoFitColumns(ws, 12, 50);
  }

  _buildRoleSheets(workbook, auditResults) {
    const usedNames = new Set(workbook.worksheets.map((s) => s.name.toLowerCase()));

    for (const item of auditResults) {
      const roleName = item.role_name || item.roleName || 'ROLE';
      let sheetName = sanitizeSheetName(roleName);
      let suffix = 1;
      while (usedNames.has(sheetName.toLowerCase())) {
        const tag = `_${suffix++}`;
        sheetName = `${sanitizeSheetName(roleName).slice(0, 31 - tag.length)}${tag}`;
      }
      usedNames.add(sheetName.toLowerCase());

      const ws = workbook.addWorksheet(sheetName);
      const headers = [
        'Permission Name',
        'Role',
        'Path',
        'View',
        'Create',
        'Update',
        'Delete',
        'Rights Granted',
        'Risk Flag',
      ];
      const headerRow = ws.addRow(headers);
      styleHeaderRow(headerRow);
      ws.views = [{ state: 'frozen', ySplit: 1 }];

      for (const perm of item.permissions || []) {
        const riskFlag = getRiskFlag(perm);
        ws.addRow([
          perm.permission_name || perm.permissionName || '',
          roleName,
          perm.path || '',
          (perm.view_checked || perm.viewChecked) ? 'Yes' : 'No',
          (perm.create_checked || perm.createChecked) ? 'Yes' : 'No',
          (perm.update_checked || perm.updateChecked) ? 'Yes' : 'No',
          (perm.delete_checked || perm.deleteChecked) ? 'Yes' : 'No',
          perm.rights_granted || perm.rightsGranted || 'None',
          riskFlag,
        ]);
      }

      autoFitColumns(ws, 12, 50);
    }
  }

  _buildRoleComparisonSheet(workbook, auditResults) {
    const ws = workbook.addWorksheet('Role Comparison');
    const roleNames = auditResults.map((r) => r.role_name || r.roleName || 'ROLE');
    const headers = ['Permission Name', 'Path', ...roleNames];
    const headerRow = ws.addRow(headers);
    styleHeaderRow(headerRow);
    ws.views = [{ state: 'frozen', xSplit: 2, ySplit: 1 }];

    const orderedKeys = [];
    const permMeta = new Map();
    const rolePermLookup = new Map();

    for (const item of auditResults) {
      const roleName = item.role_name || item.roleName || 'ROLE';
      const roleMap = new Map();
      const occCounts = new Map();

      for (const perm of item.permissions || []) {
        const pName = perm.permission_name || perm.permissionName || '';
        const pPath = perm.path || '';
        const baseKey = `${pName}::${pPath}`;
        const occ = perm.occurrence || ((occCounts.get(baseKey) || 0) + 1);
        occCounts.set(baseKey, occ);
        const key = `${baseKey}#${occ}`;

        if (!permMeta.has(key)) {
          permMeta.set(key, { permissionName: pName, path: pPath });
          orderedKeys.push(key);
        }
        roleMap.set(key, formatRightsShorthand(perm));
      }
      rolePermLookup.set(roleName, roleMap);
    }

    for (const key of orderedKeys) {
      const meta = permMeta.get(key);
      const rowValues = [meta.permissionName, meta.path];
      for (const roleName of roleNames) {
        rowValues.push(rolePermLookup.get(roleName)?.get(key) || '-');
      }
      ws.addRow(rowValues);
    }

    autoFitColumns(ws, 12, 45);
  }
}

export default ExcelReporter;
