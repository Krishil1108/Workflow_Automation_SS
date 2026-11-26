import ExcelJS from 'exceljs';
import fs from 'fs';
import path from 'path';

function cleanText(val) {
  if (val == null) return '';
  if (typeof val === 'object' && val.text != null) val = val.text;
  if (typeof val === 'object' && Array.isArray(val.richText)) {
    val = val.richText.map((r) => r.text || '').join('');
  }
  return String(val).replace(/\s+/g, ' ').trim();
}

export function isTruthyRight(val) {
  if (typeof val === 'boolean') return val;
  const s = cleanText(val).toUpperCase();
  return s === 'Y' || s === 'YES' || s === 'TRUE' || s === '1' || s === 'CHECKED' || s === '✓';
}

function buildRightsGranted(v, c, u, d) {
  const list = [];
  if (v) list.push('View');
  if (c) list.push('Create');
  if (u) list.push('Update');
  if (d) list.push('Delete');
  return list.length > 0 ? list.join(', ') : 'None';
}

function computeRiskFlag({ deleteChecked, createChecked, updateChecked, viewChecked }) {
  const hasDelete = Boolean(deleteChecked);
  const inconsistentView = Boolean((createChecked || updateChecked) && !viewChecked);
  const hasNoRights = !viewChecked && !createChecked && !updateChecked && !deleteChecked;
  if (hasDelete && inconsistentView) return 'High-Risk (Delete) + Inconsistent View';
  if (hasDelete) return 'High-Risk (Delete)';
  if (inconsistentView) return 'Inconsistent (No View)';
  if (hasNoRights) return 'No Rights';
  return 'Normal';
}

function extractDateInfoFromFilename(fileName) {
  const match = fileName.match(/(\d{4})(\d{2})(\d{2})_(\d{2})(\d{2})(\d{2})/);
  if (match) {
    const [, Y, M, D, h, m, s] = match;
    return {
      auditDate: `${Y}-${M}-${D}`,
      timestamp: `${Y}-${M}-${D} ${h}:${m}:${s}`,
      dateStr: `${Y}${M}${D}`,
    };
  }
  const shortMatch = fileName.match(/(\d{4})-?(\d{2})-?(\d{2})/);
  if (shortMatch) {
    const [, Y, M, D] = shortMatch;
    return {
      auditDate: `${Y}-${M}-${D}`,
      timestamp: `${Y}-${M}-${D} 00:00:00`,
      dateStr: `${Y}${M}${D}`,
    };
  }
  return null;
}

export function listAvailableReports(reportsDir) {
  if (!reportsDir || !fs.existsSync(reportsDir)) return [];

  const files = fs.readdirSync(reportsDir);
  const reports = [];

  for (const fileName of files) {
    if (!fileName.endsWith('.xlsx')) continue;
    if (fileName.startsWith('~$')) continue;
    if (!fileName.startsWith('role_permissions_report_')) continue;

    const filePath = path.join(reportsDir, fileName);
    const stat = fs.statSync(filePath);
    const parsed = extractDateInfoFromFilename(fileName);

    let dateStr;
    let timestamp;
    if (parsed) {
      dateStr = parsed.dateStr;
      timestamp = parsed.timestamp;
    } else {
      const mtime = stat.mtime;
      const pad = (n) => String(n).padStart(2, '0');
      dateStr = `${mtime.getFullYear()}${pad(mtime.getMonth() + 1)}${pad(mtime.getDate())}`;
      timestamp = `${mtime.getFullYear()}-${pad(mtime.getMonth() + 1)}-${pad(mtime.getDate())} ${pad(mtime.getHours())}:${pad(mtime.getMinutes())}:${pad(mtime.getSeconds())}`;
    }

    reports.push({
      fileName,
      filePath,
      dateStr,
      timestamp,
      mtimeMs: stat.mtimeMs,
    });
  }

  reports.sort((a, b) => {
    if (a.timestamp !== b.timestamp) return a.timestamp.localeCompare(b.timestamp);
    return a.fileName.localeCompare(b.fileName);
  });

  return reports;
}

export function findMasterReportPath(reportsDir) {
  if (process.env.MASTER_REPORT_FILE) {
    const custom = path.isAbsolute(process.env.MASTER_REPORT_FILE)
      ? process.env.MASTER_REPORT_FILE
      : path.join(reportsDir, process.env.MASTER_REPORT_FILE);
    if (fs.existsSync(custom)) return custom;
  }

  const preferred = path.join(reportsDir, 'Instaworkflows_Roles&Permissions.xlsx');
  if (fs.existsSync(preferred)) return preferred;

  if (!reportsDir || !fs.existsSync(reportsDir)) return null;

  const ignoredPrefixes = [
    '~$',
    'role_permissions_report_',
    'Master_vs_Actual_Comparison_',
    'comparison_report_',
    'datewise_permission_changes_',
    'all_days_permission_comparison',
    'general_permission_comparison_ledger',
    'test_',
  ];

  const candidates = fs.readdirSync(reportsDir).filter((f) => {
    if (!f.toLowerCase().endsWith('.xlsx')) return false;
    return !ignoredPrefixes.some((p) => f.startsWith(p));
  });

  if (candidates.length === 0) return null;
  const masterLike = candidates.find((f) => /master|roles.*permissions/i.test(f));
  return path.join(reportsDir, masterLike || candidates[0]);
}

function detectPermissionHeaders(headerRow) {
  const values = [];
  for (let c = 1; c <= Math.max(headerRow.cellCount, 9); c++) {
    values[c] = cleanText(headerRow.getCell(c).value).toLowerCase();
  }

  const findCol = (pred) => {
    for (let c = 1; c < values.length; c++) {
      if (values[c] && pred(values[c])) return c;
    }
    return null;
  };

  const permCol = findCol((v) => v === 'permission name' || v.includes('permission'));
  const pathCol = findCol((v) => v === 'path' || v.includes('url'));
  const viewCol = findCol((v) => v === 'view');
  const createCol = findCol((v) => v === 'create');
  const updateCol = findCol((v) => v === 'update');
  const deleteCol = findCol((v) => v === 'delete');
  const roleCol = findCol((v) => v === 'role');

  if (!permCol || !viewCol || !createCol || !updateCol || !deleteCol) {
    return null;
  }

  return { permCol, roleCol, pathCol, viewCol, createCol, updateCol, deleteCol };
}

function createPermissionRecord({ roleName, permissionName, pathVal, occurrence, viewChecked, createChecked, updateChecked, deleteChecked }) {
  const hasDelete = Boolean(deleteChecked);
  const inconsistentView = Boolean((createChecked || updateChecked) && !viewChecked);
  const hasNoRights = !viewChecked && !createChecked && !updateChecked && !deleteChecked;
  const rightsGranted = buildRightsGranted(viewChecked, createChecked, updateChecked, deleteChecked);

  return {
    role: roleName,
    permissionName,
    permission_name: permissionName,
    path: pathVal,
    occurrence,
    viewChecked,
    view_checked: viewChecked,
    createChecked,
    create_checked: createChecked,
    updateChecked,
    update_checked: updateChecked,
    deleteChecked,
    delete_checked: deleteChecked,
    hasDelete,
    has_delete: hasDelete,
    inconsistentView,
    inconsistent_view: inconsistentView,
    hasNoRights,
    has_no_rights: hasNoRights,
    rightsGranted,
    rights_granted: rightsGranted,
    riskFlag: computeRiskFlag({ deleteChecked, createChecked, updateChecked, viewChecked }),
  };
}

function addRecordToMaps(record, rolePermissionsMap, rolePermissionsListMap, occMap) {
  const roleName = record.role;
  if (!rolePermissionsMap.has(roleName)) rolePermissionsMap.set(roleName, new Map());
  if (!rolePermissionsListMap.has(roleName)) rolePermissionsListMap.set(roleName, []);
  if (!occMap.has(roleName)) occMap.set(roleName, new Map());

  const roleOcc = occMap.get(roleName);
  const baseKey = `${record.permissionName}::${record.path}`;
  const occ = record.occurrence || ((roleOcc.get(baseKey) || 0) + 1);
  roleOcc.set(baseKey, occ);
  record.occurrence = occ;

  const roleMap = rolePermissionsMap.get(roleName);
  // Keep primary key compatible with `${permName}::${path}` when first occurrence, and `#occ` for duplicates
  const key = occ === 1 ? baseKey : `${baseKey}#${occ}`;
  roleMap.set(key, record);
  rolePermissionsListMap.get(roleName).push(record);
}

export async function loadMasterReport(filePath) {
  if (!filePath || !fs.existsSync(filePath)) {
    throw new Error(`Master file not found: ${filePath}`);
  }

  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(filePath);

  const fileName = path.basename(filePath);
  const stat = fs.statSync(filePath);
  const pad = (n) => String(n).padStart(2, '0');
  const mtime = stat.mtime;
  const auditDate = `${mtime.getFullYear()}-${pad(mtime.getMonth() + 1)}-${pad(mtime.getDate())}`;
  const timestamp = `${auditDate} ${pad(mtime.getHours())}:${pad(mtime.getMinutes())}:${pad(mtime.getSeconds())}`;

  const roles = [];
  const summaryList = [];
  const roleSummaryMap = new Map();
  const permissionsList = [];
  const rolePermissionsMap = new Map();
  const rolePermissionsListMap = new Map();
  const occMap = new Map();

  for (const ws of workbook.worksheets) {
    if (ws.rowCount < 2) continue;
    const headerRow = ws.getRow(1);
    const cols = detectPermissionHeaders(headerRow);
    if (!cols) continue;

    // Sheet name is the authoritative role name in the master file
    // (e.g. DEPARTMENT MANAGER sheet has 'Stridely Admin' in col B as a copy artifact)
    const roleName = ws.name.trim();
    if (!roles.includes(roleName)) roles.push(roleName);

    let rolePermsCount = 0;
    let roleRightsCount = 0;

    for (let r = 2; r <= ws.rowCount; r++) {
      const row = ws.getRow(r);
      const permissionName = cleanText(row.getCell(cols.permCol).value);
      const pathVal = cols.pathCol ? cleanText(row.getCell(cols.pathCol).value) : '';

      if (!permissionName && !pathVal) continue;

      const viewChecked = isTruthyRight(row.getCell(cols.viewCol).value);
      const createChecked = isTruthyRight(row.getCell(cols.createCol).value);
      const updateChecked = isTruthyRight(row.getCell(cols.updateCol).value);
      const deleteChecked = isTruthyRight(row.getCell(cols.deleteCol).value);

      rolePermsCount++;
      roleRightsCount += (viewChecked ? 1 : 0) + (createChecked ? 1 : 0) + (updateChecked ? 1 : 0) + (deleteChecked ? 1 : 0);

      const record = createPermissionRecord({
        roleName,
        permissionName,
        pathVal,
        viewChecked,
        createChecked,
        updateChecked,
        deleteChecked,
      });

      permissionsList.push(record);
      addRecordToMaps(record, rolePermissionsMap, rolePermissionsListMap, occMap);
    }

    const summaryItem = {
      roleName,
      expectedPerms: rolePermsCount,
      collectedPerms: rolePermsCount,
      headerSelected: roleRightsCount,
      collectedRights: roleRightsCount,
      status: 'MASTER',
    };
    summaryList.push(summaryItem);
    roleSummaryMap.set(roleName, summaryItem);
  }

  return {
    fileName,
    filePath,
    isMaster: true,
    timestamp,
    auditDate,
    roles,
    summaryList,
    roleSummaryMap,
    permissionsList,
    rolePermissionsMap,
    rolePermissionsListMap,
  };
}

export async function loadAuditReport(filePath) {
  if (!filePath || !fs.existsSync(filePath)) {
    throw new Error(`Audit report not found: ${filePath}`);
  }

  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(filePath);

  const allPermsWs = workbook.getWorksheet('All Permissions');
  const summaryWs = workbook.getWorksheet('Summary');

  if (!allPermsWs && !summaryWs) {
    return loadMasterReport(filePath);
  }

  const fileName = path.basename(filePath);
  const stat = fs.statSync(filePath);
  const parsed = extractDateInfoFromFilename(fileName);
  const pad = (n) => String(n).padStart(2, '0');
  const mtime = stat.mtime;
  const auditDate = parsed
    ? parsed.auditDate
    : `${mtime.getFullYear()}-${pad(mtime.getMonth() + 1)}-${pad(mtime.getDate())}`;
  const timestamp = parsed
    ? parsed.timestamp
    : `${auditDate} ${pad(mtime.getHours())}:${pad(mtime.getMinutes())}:${pad(mtime.getSeconds())}`;

  const roles = [];
  const summaryList = [];
  const roleSummaryMap = new Map();
  const permissionsList = [];
  const rolePermissionsMap = new Map();
  const rolePermissionsListMap = new Map();
  const occMap = new Map();

  if (summaryWs && summaryWs.rowCount >= 2) {
    for (let r = 2; r <= summaryWs.rowCount; r++) {
      const row = summaryWs.getRow(r);
      const roleName = cleanText(row.getCell(1).value);
      if (!roleName) continue;

      const expectedPerms = Number(row.getCell(2).value) || 0;
      const collectedPerms = Number(row.getCell(3).value) || 0;
      const headerSelected = Number(row.getCell(5).value) || 0;
      const collectedRights = Number(row.getCell(6).value) || 0;
      const status = cleanText(row.getCell(8).value) || 'PASS';

      if (!roles.includes(roleName)) roles.push(roleName);
      const item = {
        roleName,
        expectedPerms,
        collectedPerms,
        headerSelected,
        collectedRights,
        status,
      };
      summaryList.push(item);
      roleSummaryMap.set(roleName, item);
    }
  }

  if (allPermsWs && allPermsWs.rowCount >= 2) {
    const headerCols = detectPermissionHeaders(allPermsWs.getRow(1)) || {
      roleCol: 1,
      permCol: 2,
      pathCol: 3,
      viewCol: 4,
      createCol: 5,
      updateCol: 6,
      deleteCol: 7,
    };

    for (let r = 2; r <= allPermsWs.rowCount; r++) {
      const row = allPermsWs.getRow(r);
      const roleName = headerCols.roleCol ? cleanText(row.getCell(headerCols.roleCol).value) : '';
      const permissionName = cleanText(row.getCell(headerCols.permCol).value);
      const pathVal = headerCols.pathCol ? cleanText(row.getCell(headerCols.pathCol).value) : '';

      if (!roleName || (!permissionName && !pathVal)) continue;
      if (!roles.includes(roleName)) roles.push(roleName);

      const record = createPermissionRecord({
        roleName,
        permissionName,
        pathVal,
        viewChecked: isTruthyRight(row.getCell(headerCols.viewCol).value),
        createChecked: isTruthyRight(row.getCell(headerCols.createCol).value),
        updateChecked: isTruthyRight(row.getCell(headerCols.updateCol).value),
        deleteChecked: isTruthyRight(row.getCell(headerCols.deleteCol).value),
      });

      permissionsList.push(record);
      addRecordToMaps(record, rolePermissionsMap, rolePermissionsListMap, occMap);
    }
  }

  for (const roleName of roles) {
    if (!roleSummaryMap.has(roleName)) {
      const perms = rolePermissionsListMap.get(roleName) || [];
      const rightsCount = perms.reduce((acc, p) => {
        return acc + (p.viewChecked ? 1 : 0) + (p.createChecked ? 1 : 0) + (p.updateChecked ? 1 : 0) + (p.deleteChecked ? 1 : 0);
      }, 0);
      const item = {
        roleName,
        expectedPerms: perms.length,
        collectedPerms: perms.length,
        headerSelected: rightsCount,
        collectedRights: rightsCount,
        status: 'PASS',
      };
      summaryList.push(item);
      roleSummaryMap.set(roleName, item);
    }
  }

  return {
    fileName,
    filePath,
    isMaster: false,
    timestamp,
    auditDate,
    roles,
    summaryList,
    roleSummaryMap,
    permissionsList,
    rolePermissionsMap,
    rolePermissionsListMap,
  };
}

export function buildAuditFromResults(auditResults, reportFilePath = null) {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const auditDate = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  const timestamp = `${auditDate} ${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;

  const roles = [];
  const summaryList = [];
  const roleSummaryMap = new Map();
  const permissionsList = [];
  const rolePermissionsMap = new Map();
  const rolePermissionsListMap = new Map();
  const occMap = new Map();

  for (const item of auditResults) {
    const roleName = cleanText(item.role_name || item.roleName);
    if (!roleName) continue;
    if (!roles.includes(roleName)) roles.push(roleName);

    const perms = item.permissions || [];
    let collectedRights = 0;

    for (const p of perms) {
      const viewChecked = Boolean(p.view_checked ?? p.viewChecked);
      const createChecked = Boolean(p.create_checked ?? p.createChecked);
      const updateChecked = Boolean(p.update_checked ?? p.updateChecked);
      const deleteChecked = Boolean(p.delete_checked ?? p.deleteChecked);
      collectedRights += (viewChecked ? 1 : 0) + (createChecked ? 1 : 0) + (updateChecked ? 1 : 0) + (deleteChecked ? 1 : 0);

      const record = createPermissionRecord({
        roleName,
        permissionName: cleanText(p.permission_name || p.permissionName),
        pathVal: cleanText(p.path),
        occurrence: p.occurrence,
        viewChecked,
        createChecked,
        updateChecked,
        deleteChecked,
      });

      permissionsList.push(record);
      addRecordToMaps(record, rolePermissionsMap, rolePermissionsListMap, occMap);
    }

    const headerSummary = item.header_summary || item.headerSummary || {};
    const summaryItem = {
      roleName,
      expectedPerms: headerSummary.total_permissions ?? perms.length,
      collectedPerms: perms.length,
      headerSelected: headerSummary.selected_count ?? collectedRights,
      collectedRights,
      status: item.status || 'PASS',
    };
    summaryList.push(summaryItem);
    roleSummaryMap.set(roleName, summaryItem);
  }

  return {
    fileName: reportFilePath ? path.basename(reportFilePath) : `live_audit_${auditDate}.xlsx`,
    filePath: reportFilePath || '',
    isMaster: false,
    timestamp,
    auditDate,
    roles,
    summaryList,
    roleSummaryMap,
    permissionsList,
    rolePermissionsMap,
    rolePermissionsListMap,
  };
}

export class ReportReader {
  static listAvailableReports = listAvailableReports;
  static findMasterReportPath = findMasterReportPath;
  static loadMasterReport = loadMasterReport;
  static loadAuditReport = loadAuditReport;
  static buildAuditFromResults = buildAuditFromResults;
}

export default ReportReader;
