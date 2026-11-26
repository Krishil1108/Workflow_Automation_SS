import assert from 'assert';
import path from 'path';
import fs from 'fs';
import settings, { getReportFilepath, validateConfig, REPORTS_DIR } from '../config/settings.js';
import { logger, LOG_FILE } from '../utils/logger.js';
import { BasePage } from '../pages/base_page.js';
import { LoginPage, LoginError } from '../pages/login_page.js';
import { SidebarNav } from '../pages/sidebar_nav.js';
import { RolesPage } from '../pages/roles_page.js';
import { PermissionsModal } from '../pages/permissions_modal.js';
import { ExcelReporter } from '../reports/excel_reporter.js';
import {
  LOCATORS,
  COMMON_LOCATORS,
  LOGIN_LOCATORS,
  DASHBOARD_LOCATORS,
  SIDEBAR_LOCATORS,
  ROLES_LOCATORS,
  PERMISSIONS_MODAL_LOCATORS,
} from '../locators/index.js';
import {
  ReportReader,
  findMasterReportPath,
  loadMasterReport,
  loadAuditReport,
  listAvailableReports,
  compareMasterWithActual,
  compareTwoAudits,
  generateMultiDayLedgerData,
  ComparisonReporter,
} from '../reports/index.js';
import { runMasterComparison, runPairComparison, runGeneralLedger } from '../compare.js';
import ExcelJS from 'exceljs';

async function runTests() {
  console.log("==========================================");
  console.log("RUNNING PLAYWRIGHT JS TEST SUITE");
  console.log("==========================================");

  let passed = 0;
  let failed = 0;

  function test(name, fn) {
    try {
      fn();
      console.log(`  ✓ ${name}`);
      passed++;
    } catch (e) {
      console.error(`  ✗ ${name}: ${e.message}`);
      failed++;
    }
  }

  async function testAsync(name, fn) {
    try {
      await fn();
      console.log(`  ✓ ${name}`);
      passed++;
    } catch (e) {
      console.error(`  ✗ ${name}: ${e.message}`);
      failed++;
    }
  }

  test('Settings: exports required paths and directories', () => {
    assert.ok(settings.BASE_DIR, 'BASE_DIR should exist');
    assert.ok(fs.existsSync(settings.SCREENSHOTS_DIR), 'SCREENSHOTS_DIR should exist on disk');
    assert.ok(fs.existsSync(settings.REPORTS_DIR), 'REPORTS_DIR should exist on disk');
    assert.strictEqual(typeof settings.DEFAULT_TIMEOUT, 'number');
    assert.strictEqual(typeof settings.HEADLESS, 'boolean');
  });

  test('Settings: getReportFilepath returns valid timestamped xlsx path', () => {
    const reportPath = getReportFilepath();
    assert.ok(reportPath.endsWith('.xlsx'), 'Should end with .xlsx');
    assert.ok(reportPath.includes('role_permissions_report_'), 'Should contain prefix');
  });

  test('Settings: validateConfig succeeds when variables are present', () => {
    assert.doesNotThrow(() => validateConfig());
  });

  test('Logger: logs to audit.log and console without crashing', () => {
    const testMsg = `Test verification log entry ${Date.now()}`;
    logger.debug(testMsg);
    logger.info(testMsg);
    logger.warn(testMsg);
    logger.error(testMsg);
    logger.critical(testMsg);

    assert.ok(fs.existsSync(LOG_FILE), 'audit.log should exist');
    const logContent = fs.readFileSync(LOG_FILE, 'utf8');
    assert.ok(logContent.includes(testMsg), 'Log content should contain testMsg');
  });

  test('Locators: centralized locators define all required UI selectors', () => {
    assert.ok(COMMON_LOCATORS.alert);
    assert.ok(COMMON_LOCATORS.spinner);
    assert.ok(COMMON_LOCATORS.dialog);
    assert.ok(COMMON_LOCATORS.cancelButton);
    assert.ok(COMMON_LOCATORS.closeButton);

    assert.ok(LOGIN_LOCATORS.emailInput);
    assert.ok(LOGIN_LOCATORS.continueButtonRole);
    assert.ok(LOGIN_LOCATORS.passwordInput);
    assert.ok(LOGIN_LOCATORS.loginSubmitButtonRole);
    assert.ok(LOGIN_LOCATORS.errorAlert);

    assert.ok(DASHBOARD_LOCATORS.container);
    assert.ok(DASHBOARD_LOCATORS.header);
    assert.ok(DASHBOARD_LOCATORS.headingText);

    assert.ok(SIDEBAR_LOCATORS.sidebarContainer);
    assert.ok(SIDEBAR_LOCATORS.administrationName);
    assert.ok(SIDEBAR_LOCATORS.mastersName);
    assert.ok(SIDEBAR_LOCATORS.rolesPermissionsName);

    assert.ok(ROLES_LOCATORS.tableContainer);
    assert.ok(ROLES_LOCATORS.tableRows);
    assert.ok(ROLES_LOCATORS.paginationFooter);
    assert.ok(ROLES_LOCATORS.nextButton);
    assert.ok(ROLES_LOCATORS.prevButton);
    assert.ok(ROLES_LOCATORS.nextButtonRoleName);
    assert.ok(ROLES_LOCATORS.prevButtonRoleName);
    assert.ok(ROLES_LOCATORS.permissionsButtonRoleName);

    assert.ok(PERMISSIONS_MODAL_LOCATORS.modalContainer);
    assert.ok(PERMISSIONS_MODAL_LOCATORS.cancelButtonRoleName);
    assert.ok(PERMISSIONS_MODAL_LOCATORS.scrollContainers);
    assert.ok(PERMISSIONS_MODAL_LOCATORS.tableHeaderRow);
    assert.ok(Array.isArray(PERMISSIONS_MODAL_LOCATORS.forbiddenButtons));

    assert.ok(LOCATORS.common);
    assert.ok(LOCATORS.login);
    assert.ok(LOCATORS.dashboard);
    assert.ok(LOCATORS.sidebar);
    assert.ok(LOCATORS.roles);
    assert.ok(LOCATORS.permissions);
  });

  const createMockLocator = () => {
    const loc = {
      first: () => createMockLocator(),
      last: () => createMockLocator(),
      filter: () => createMockLocator(),
      nth: () => createMockLocator(),
      or: () => createMockLocator(),
      locator: () => createMockLocator(),
      getByRole: () => createMockLocator(),
      getByText: () => createMockLocator(),
      count: async () => 1,
      isVisible: async () => true,
      waitFor: async () => { },
      innerText: async () => 'Mock Text',
      fill: async () => { },
      scrollIntoViewIfNeeded: async () => { },
      click: async () => { },
      getAttribute: async () => null,
      isDisabled: async () => false,
      isChecked: async () => true,
    };
    return loc;
  };

  const mockPage = {
    locator: (selector) => createMockLocator(),
    getByRole: (role, opts) => createMockLocator(),
    getByText: (text, opts) => createMockLocator(),
    screenshot: async () => Buffer.from('mock screenshot'),
    goto: async () => { },
    waitForLoadState: async () => { },
    waitForTimeout: async () => { },
  };

  test('BasePage: instantiates with expected methods and defaults', () => {
    const basePage = new BasePage(mockPage);
    assert.strictEqual(basePage.page, mockPage);
    assert.strictEqual(typeof basePage.safeClick, 'function');
    assert.strictEqual(typeof basePage.safeFill, 'function');
    assert.strictEqual(typeof basePage.takeScreenshot, 'function');
    assert.strictEqual(typeof basePage.waitForVisible, 'function');
    assert.strictEqual(typeof basePage.waitForHidden, 'function');
    assert.strictEqual(typeof basePage.safe_click, 'function');
    assert.strictEqual(typeof basePage.take_screenshot, 'function');
  });

  test('LoginPage: instantiates with expected locators and LoginError', () => {
    const loginPage = new LoginPage(mockPage);
    assert.ok(loginPage.emailInput);
    assert.ok(loginPage.continueButton);
    assert.ok(loginPage.passwordInput);
    assert.ok(loginPage.loginSubmitButton);
    assert.ok(loginPage.dashboardIndicator);
    assert.ok(loginPage.errorAlert);

    const err = new LoginError('Invalid credentials');
    assert.strictEqual(err.name, 'LoginError');
    assert.strictEqual(err.message, 'Invalid credentials');
  });

  test('SidebarNav: instantiates with administration, masters, and roles locators', () => {
    const nav = new SidebarNav(mockPage);
    assert.ok(nav.sidebarContainer);
    assert.ok(nav.administrationItem);
    assert.ok(nav.mastersItem);
    assert.ok(nav.rolesPermissionsItem);
  });

  test('RolesPage: instantiates with table, row, and pagination locators', () => {
    const rolesPage = new RolesPage(mockPage);
    assert.ok(rolesPage.tableContainer);
    assert.ok(rolesPage.tableRows);
    assert.ok(rolesPage.paginationFooter);
    assert.ok(rolesPage.nextButton);
    assert.ok(rolesPage.prevButton);
  });

  test('PermissionsModal: defines forbidden action buttons for READ-ONLY safety', () => {
    assert.ok(Array.isArray(PermissionsModal.FORBIDDEN_BUTTONS));
    assert.ok(PermissionsModal.FORBIDDEN_BUTTONS.includes('save'));
    assert.ok(PermissionsModal.FORBIDDEN_BUTTONS.includes('save permissions'));
    assert.ok(PermissionsModal.FORBIDDEN_BUTTONS.includes('select all'));
    assert.ok(PermissionsModal.FORBIDDEN_BUTTONS.includes('clear all'));
    assert.ok(PermissionsModal.FORBIDDEN_BUTTONS.includes('submit'));
    assert.ok(PermissionsModal.FORBIDDEN_BUTTONS.includes('apply'));

    const modal = new PermissionsModal(mockPage, 'ADMIN_ROLE');
    assert.strictEqual(modal.roleName, 'ADMIN_ROLE');
    assert.ok(modal.modalContainer);
    assert.ok(modal.headerSummaryLocator);
    assert.ok(modal.cancelButton);
  });

  await testAsync('ExcelReporter: produces multi-sheet report with exact formatting', async () => {
    const testReportPath = path.resolve(settings.REPORTS_DIR, 'test_suite_report.xlsx');
    const reporter = new ExcelReporter(testReportPath);

    const sampleData = [
      {
        role_name: 'TEST_ROLE_1',
        header_summary: { selected_count: 2, total_rights: 8, total_permissions: 2 },
        permissions: [
          {
            role: 'TEST_ROLE_1',
            permission_name: 'Permission Alpha',
            path: '/path/alpha',
            view: 'Yes',
            create: 'Yes',
            update: 'No',
            delete: 'No',
            view_checked: true,
            create_checked: true,
            update_checked: false,
            delete_checked: false,
            rights_granted: 'View, Create',
            has_no_rights: false,
            has_delete: false,
            inconsistent_view: false,
          },
          {
            role: 'TEST_ROLE_1',
            permission_name: 'Permission Beta',
            path: '/path/beta',
            view: 'No',
            create: 'No',
            update: 'No',
            delete: 'No',
            view_checked: false,
            create_checked: false,
            update_checked: false,
            delete_checked: false,
            rights_granted: 'None',
            has_no_rights: true,
            has_delete: false,
            inconsistent_view: false,
          },
        ],
        status: 'PASS',
      },
      {
        role_name: 'TEST_ROLE_2',
        header_summary: { selected_count: 3, total_rights: 8, total_permissions: 2 },
        permissions: [
          {
            role: 'TEST_ROLE_2',
            permission_name: 'Permission Alpha',
            path: '/path/alpha',
            view: 'No',
            create: 'Yes',
            update: 'No',
            delete: 'No',
            view_checked: false,
            create_checked: true,
            update_checked: false,
            delete_checked: false,
            rights_granted: 'Create',
            has_no_rights: false,
            has_delete: false,
            inconsistent_view: true,
          },
          {
            role: 'TEST_ROLE_2',
            permission_name: 'Permission Beta',
            path: '/path/beta',
            view: 'Yes',
            create: 'No',
            update: 'No',
            delete: 'Yes',
            view_checked: true,
            create_checked: false,
            update_checked: false,
            delete_checked: true,
            rights_granted: 'View, Delete',
            has_no_rights: false,
            has_delete: true,
            inconsistent_view: false,
          },
        ],
        status: 'PASS',
      },
    ];

    await reporter.generateReport(sampleData);

    assert.ok(fs.existsSync(testReportPath), 'Report file should exist');

    const readWb = new ExcelJS.Workbook();
    await readWb.xlsx.readFile(testReportPath);

    const sheetNames = readWb.worksheets.map(ws => ws.name);
    assert.ok(sheetNames.includes('Summary'), 'Should have Summary sheet');
    assert.ok(sheetNames.includes('All Permissions'), 'Should have All Permissions sheet');
    assert.ok(sheetNames.includes('TEST_ROLE_1'), 'Should have TEST_ROLE_1 sheet');
    assert.ok(sheetNames.includes('TEST_ROLE_2'), 'Should have TEST_ROLE_2 sheet');
    assert.ok(sheetNames.includes('Role Comparison'), 'Should have Role Comparison sheet');

    const summaryWs = readWb.getWorksheet('Summary');
    assert.strictEqual(summaryWs.getRow(1).getCell(1).value, 'Role Name');
    assert.strictEqual(summaryWs.getRow(1).getCell(4).value, 'Perms Match');
    assert.strictEqual(summaryWs.getRow(1).getCell(8).value, 'Validation Status');

    assert.strictEqual(summaryWs.getRow(2).getCell(1).value, 'TEST_ROLE_1');
    assert.strictEqual(summaryWs.getRow(2).getCell(4).value, 'PASS');
    assert.strictEqual(summaryWs.getRow(2).getCell(7).value, 'PASS');
    assert.strictEqual(summaryWs.getRow(2).getCell(8).value, 'PASS');

    const matrixWs = readWb.getWorksheet('Role Comparison');
    assert.strictEqual(matrixWs.getRow(1).getCell(1).value, 'Permission Name');
    assert.strictEqual(matrixWs.getRow(1).getCell(2).value, 'Path');
    assert.strictEqual(matrixWs.getRow(1).getCell(3).value, 'TEST_ROLE_1');
    assert.strictEqual(matrixWs.getRow(1).getCell(4).value, 'TEST_ROLE_2');

    assert.strictEqual(matrixWs.getRow(2).getCell(1).value, 'Permission Alpha');
    assert.strictEqual(matrixWs.getRow(2).getCell(3).value, 'V, C');
    assert.strictEqual(matrixWs.getRow(2).getCell(4).value, 'C');

    fs.unlinkSync(testReportPath);
  });

  // Create temporary audit fixture files only if fewer than 2 exist on disk
  const createdTempFixtures = [];
  const existingReports = listAvailableReports(REPORTS_DIR);
  if (existingReports.length < 2) {
    const fixtureReporterA = new ExcelReporter(path.resolve(REPORTS_DIR, 'role_permissions_report_20261101_090000.xlsx'));
    const fixtureReporterB = new ExcelReporter(path.resolve(REPORTS_DIR, 'role_permissions_report_20261102_090000.xlsx'));
    const makeSample = (createFlag) => ([
      {
        role_name: 'FIXTURE_ROLE',
        header_summary: { selected_count: createFlag ? 2 : 1, total_rights: 4, total_permissions: 1 },
        permissions: [
          {
            role: 'FIXTURE_ROLE',
            permission_name: 'Dashboard',
            path: '/dashboard',
            view_checked: true,
            create_checked: createFlag,
            update_checked: false,
            delete_checked: false,
            rights_granted: createFlag ? 'View, Create' : 'View',
            has_no_rights: false,
            has_delete: false,
            inconsistent_view: false,
          },
        ],
        status: 'PASS',
      },
    ]);
    await fixtureReporterA.generateReport(makeSample(false));
    await fixtureReporterB.generateReport(makeSample(true));
    createdTempFixtures.push(fixtureReporterA.outputPath, fixtureReporterB.outputPath);
  }

  try {
    test('ReportReader: listAvailableReports identifies downloaded report files', () => {
      const list = listAvailableReports(REPORTS_DIR);
      assert.ok(Array.isArray(list));
      assert.ok(list.length > 0, 'Should find reports in reports folder');
      assert.ok(list[0].fileName.endsWith('.xlsx'));
      assert.ok(list[0].dateStr.length >= 8);
      assert.ok(list[0].filePath);
    });

    await testAsync('ReportReader: loadAuditReport parses summary and permissions correctly', async () => {
      const reports = listAvailableReports(REPORTS_DIR);
      assert.ok(reports.length > 0);
      const reportData = await loadAuditReport(reports[reports.length - 1].filePath);

      assert.ok(reportData.fileName);
      assert.ok(Array.isArray(reportData.roles));
      assert.ok(reportData.roles.length > 0);
      assert.ok(Array.isArray(reportData.summaryList));
      assert.ok(Array.isArray(reportData.permissionsList));
      assert.ok(reportData.rolePermissionsMap instanceof Map);
    });

    await testAsync('MasterReader: finds and parses Instaworkflows_Roles&Permissions.xlsx accurately', async () => {
      const masterPath = findMasterReportPath(REPORTS_DIR);
      assert.ok(masterPath && fs.existsSync(masterPath), 'Master Excel file should exist in reports/');
      const master = await loadMasterReport(masterPath);
      assert.strictEqual(master.roles.length, 7, 'Should load 7 role sheets and skip Sheet1/Sheet3');
      assert.ok(master.roles.includes('DEPARTMENT MANAGER'), 'Should use sheet name DEPARTMENT MANAGER');
      for (const r of master.roles) {
        const list = master.rolePermissionsListMap.get(r);
        assert.strictEqual(list.length, 67, `Role ${r} should have all 67 permissions preserved`);
      }
    });

    await testAsync('MasterComparison: identical data produces NO_CHANGES_MATCH and ALL GREEN Excel', async () => {
      const masterPath = findMasterReportPath(REPORTS_DIR);
      const master = await loadMasterReport(masterPath);
      const actualClone = {
        ...master,
        fileName: 'role_permissions_report_20261125_120000.xlsx',
        auditDate: '2026-11-25',
        timestamp: '2026-11-25 12:00:00',
        isMaster: false,
      };
      const diff = compareMasterWithActual(master, actualClone);
      assert.strictEqual(diff.hasChanges, false);
      assert.strictEqual(diff.verdict, 'NO_CHANGES_MATCH');
      assert.strictEqual(diff.stats.totalChangesCount, 0);
      assert.strictEqual(diff.stats.matchedRows, 67 * 7);

      const outPath = path.resolve(REPORTS_DIR, 'test_temp_master_all_green.xlsx');
      const reporter = new ComparisonReporter();
      await reporter.generateMasterComparisonReport(diff, outPath);
      assert.ok(fs.existsSync(outPath));

      const wb = new ExcelJS.Workbook();
      await wb.xlsx.readFile(outPath);
      const sumWs = wb.getWorksheet('Comparison Summary');
      assert.strictEqual(sumWs.getCell('A1').fill.fgColor.argb, 'FF1E7E34');
      const allWs = wb.getWorksheet('Master vs Actual (All)');
      assert.strictEqual(allWs.getCell('A3').fill.fgColor.argb, 'FFE8F5E9');
      assert.strictEqual(allWs.getCell('N3').value, 'SAME');
      assert.strictEqual(allWs.getCell('N3').fill.fgColor.argb, 'FFC8E6C9');
      fs.unlinkSync(outPath);
    });

    await testAsync('MasterComparison: detects path, rights, added, and removed changes and highlights them', async () => {
      const masterPath = findMasterReportPath(REPORTS_DIR);
      const master = await loadMasterReport(masterPath);

      const modifiedActualListMap = new Map();
      for (const [role, list] of master.rolePermissionsListMap.entries()) {
        const clonedList = list.map((p) => ({ ...p }));
        if (role === 'CAPEX ACCOUNTING ADMIN') {
          // 1. Modify Dashboard View -> false
          clonedList[0].viewChecked = false;
          clonedList[0].view_checked = false;
          // 2. Change Capstone path -> /Capstone/
          const capIdx = clonedList.findIndex((p) => p.permissionName === 'Capstone');
          if (capIdx >= 0) clonedList[capIdx].path = '/Capstone/';
          // 3. Remove last permission (Home) and add a new permission
          clonedList.pop();
          clonedList.push({
            role,
            permissionName: 'New Audit Feature',
            permission_name: 'New Audit Feature',
            path: '/new-audit',
            viewChecked: true,
            createChecked: true,
            updateChecked: false,
            deleteChecked: false,
          });
        }
        modifiedActualListMap.set(role, clonedList);
      }

      const actualModified = {
        fileName: 'role_permissions_report_20261125_120500.xlsx',
        auditDate: '2026-11-25',
        timestamp: '2026-11-25 12:05:00',
        roles: [...master.roles],
        rolePermissionsListMap: modifiedActualListMap,
      };

      const diff = compareMasterWithActual(master, actualModified);
      assert.strictEqual(diff.hasChanges, true);
      assert.strictEqual(diff.verdict, 'CHANGES_FOUND');
      assert.strictEqual(diff.stats.changedRows, 2);
      assert.strictEqual(diff.stats.addedRows, 1);
      assert.strictEqual(diff.stats.removedRows, 1);

      const outPath = path.resolve(REPORTS_DIR, 'test_temp_master_changes.xlsx');
      const reporter = new ComparisonReporter();
      await reporter.generateMasterComparisonReport(diff, outPath);
      assert.ok(fs.existsSync(outPath));

      const wb = new ExcelJS.Workbook();
      await wb.xlsx.readFile(outPath);
      const sumWs = wb.getWorksheet('Comparison Summary');
      assert.strictEqual(sumWs.getCell('A1').fill.fgColor.argb, 'FFB71C1C');
      const diffWs = wb.getWorksheet('Changes Highlighted');
      assert.strictEqual(diffWs.rowCount, 6); // banner + header + 4 changes
      // Row 3 is Dashboard View change: Master View (col 7) & Actual View (col 8) highlighted
      assert.strictEqual(diffWs.getRow(3).getCell(7).fill.fgColor.argb, 'FFFFD54F');
      assert.strictEqual(diffWs.getRow(3).getCell(8).fill.fgColor.argb, 'FFFFD54F');
      fs.unlinkSync(outPath);
    });

    test('ComparisonEngine: compareTwoAudits identifies additions, removals, and modifications', () => {
    const mockAuditA = {
      fileName: 'audit_day1.xlsx',
      timestamp: '2026-11-01 10:00:00',
      auditDate: '2026-11-01',
      roles: ['ADMIN_ROLE'],
      summaryList: [
        { roleName: 'ADMIN_ROLE', collectedPerms: 2, collectedRights: 3, status: 'PASS' },
      ],
      roleSummaryMap: new Map([
        ['ADMIN_ROLE', { roleName: 'ADMIN_ROLE', collectedPerms: 2, collectedRights: 3, status: 'PASS' }],
      ]),
      permissionsList: [
        { role: 'ADMIN_ROLE', permissionName: 'Perm 1', path: '/p1', viewChecked: true, createChecked: true, updateChecked: false, deleteChecked: false, hasDelete: false, inconsistentView: false, hasNoRights: false, riskFlag: 'Normal' },
        { role: 'ADMIN_ROLE', permissionName: 'Perm 2', path: '/p2', viewChecked: true, createChecked: false, updateChecked: false, deleteChecked: false, hasDelete: false, inconsistentView: false, hasNoRights: false, riskFlag: 'Normal' },
      ],
      rolePermissionsMap: new Map([
        ['ADMIN_ROLE', new Map([
          ['Perm 1::/p1', { role: 'ADMIN_ROLE', permissionName: 'Perm 1', path: '/p1', viewChecked: true, createChecked: true, updateChecked: false, deleteChecked: false, hasDelete: false, inconsistentView: false, hasNoRights: false, riskFlag: 'Normal' }],
          ['Perm 2::/p2', { role: 'ADMIN_ROLE', permissionName: 'Perm 2', path: '/p2', viewChecked: true, createChecked: false, updateChecked: false, deleteChecked: false, hasDelete: false, inconsistentView: false, hasNoRights: false, riskFlag: 'Normal' }],
        ])],
      ]),
    };

    const mockAuditB = {
      fileName: 'audit_day2.xlsx',
      timestamp: '2026-11-02 10:00:00',
      auditDate: '2026-11-02',
      roles: ['ADMIN_ROLE'],
      summaryList: [
        { roleName: 'ADMIN_ROLE', collectedPerms: 2, collectedRights: 4, status: 'PASS' },
      ],
      roleSummaryMap: new Map([
        ['ADMIN_ROLE', { roleName: 'ADMIN_ROLE', collectedPerms: 2, collectedRights: 4, status: 'PASS' }],
      ]),
      permissionsList: [
        { role: 'ADMIN_ROLE', permissionName: 'Perm 1', path: '/p1', viewChecked: true, createChecked: true, updateChecked: true, deleteChecked: false, hasDelete: false, inconsistentView: false, hasNoRights: false, riskFlag: 'Normal' },
        { role: 'ADMIN_ROLE', permissionName: 'Perm 3', path: '/p3', viewChecked: true, createChecked: false, updateChecked: false, deleteChecked: true, hasDelete: true, inconsistentView: false, hasNoRights: false, riskFlag: 'High-Risk (Delete)' },
      ],
      rolePermissionsMap: new Map([
        ['ADMIN_ROLE', new Map([
          ['Perm 1::/p1', { role: 'ADMIN_ROLE', permissionName: 'Perm 1', path: '/p1', viewChecked: true, createChecked: true, updateChecked: true, deleteChecked: false, hasDelete: false, inconsistentView: false, hasNoRights: false, riskFlag: 'Normal' }],
          ['Perm 3::/p3', { role: 'ADMIN_ROLE', permissionName: 'Perm 3', path: '/p3', viewChecked: true, createChecked: false, updateChecked: false, deleteChecked: true, hasDelete: true, inconsistentView: false, hasNoRights: false, riskFlag: 'High-Risk (Delete)' }],
        ])],
      ]),
    };

    const diff = compareTwoAudits(mockAuditA, mockAuditB);

    assert.strictEqual(diff.stats.totalAddedPerms, 1);
    assert.strictEqual(diff.stats.totalRemovedPerms, 1);
    assert.strictEqual(diff.stats.totalModifiedPerms, 1);
    assert.strictEqual(diff.summaryDiffs[0].rightsDelta, '+1');

    const addedItem = diff.detailedChanges.find((c) => c.changeType === 'ADDED');
    assert.ok(addedItem);
    assert.strictEqual(addedItem.permissionName, 'Perm 3');
    assert.strictEqual(addedItem.riskChange, 'NEW HIGH-RISK (Delete Granted)');

    const removedItem = diff.detailedChanges.find((c) => c.changeType === 'REMOVED');
    assert.ok(removedItem);
    assert.strictEqual(removedItem.permissionName, 'Perm 2');

    const modifiedItem = diff.detailedChanges.find((c) => c.changeType === 'MODIFIED');
    assert.ok(modifiedItem);
    assert.strictEqual(modifiedItem.permissionName, 'Perm 1');
  });

  test('ComparisonEngine: generateMultiDayLedgerData aggregates chronological timeline and trends', () => {
    const mockAuditA = {
      fileName: 'audit_d1.xlsx',
      timestamp: '2026-11-01 10:00:00',
      auditDate: '2026-11-01',
      roles: ['ROLE_A'],
      summaryList: [{ roleName: 'ROLE_A', collectedPerms: 1, collectedRights: 1, status: 'PASS' }],
      roleSummaryMap: new Map([['ROLE_A', { roleName: 'ROLE_A', collectedPerms: 1, collectedRights: 1, status: 'PASS' }]]),
      permissionsList: [{ role: 'ROLE_A', permissionName: 'P1', path: '/p1', viewChecked: true, createChecked: false, updateChecked: false, deleteChecked: false, rightsGranted: 'View', riskFlag: 'Normal' }],
      rolePermissionsMap: new Map([['ROLE_A', new Map([['P1::/p1', { role: 'ROLE_A', permissionName: 'P1', path: '/p1', viewChecked: true, createChecked: false, updateChecked: false, deleteChecked: false }]])]]),
    };

    const mockAuditB = {
      fileName: 'audit_d2.xlsx',
      timestamp: '2026-11-05 10:00:00',
      auditDate: '2026-11-05',
      roles: ['ROLE_A'],
      summaryList: [{ roleName: 'ROLE_A', collectedPerms: 1, collectedRights: 2, status: 'PASS' }],
      roleSummaryMap: new Map([['ROLE_A', { roleName: 'ROLE_A', collectedPerms: 1, collectedRights: 2, status: 'PASS' }]]),
      permissionsList: [{ role: 'ROLE_A', permissionName: 'P1', path: '/p1', viewChecked: true, createChecked: true, updateChecked: false, deleteChecked: false, rightsGranted: 'View, Create', riskFlag: 'Normal' }],
      rolePermissionsMap: new Map([['ROLE_A', new Map([['P1::/p1', { role: 'ROLE_A', permissionName: 'P1', path: '/p1', viewChecked: true, createChecked: true, updateChecked: false, deleteChecked: false }]])]]),
    };

    const ledger = generateMultiDayLedgerData([mockAuditA, mockAuditB]);

    assert.strictEqual(ledger.dates.length, 2);
    assert.strictEqual(ledger.timeline.length, 2);
    assert.strictEqual(ledger.roleTrend[0].roleName, 'ROLE_A');
    assert.strictEqual(ledger.roleTrend[0].trend, 'INCREASED');
    assert.strictEqual(ledger.permissionsLedger[0].trend, 'EXPANDED');
  });

  await testAsync('ComparisonReporter: outputs pair comparison and multi-day general ledger workbooks', async () => {
    const reports = listAvailableReports(REPORTS_DIR);
    assert.ok(reports.length >= 2, 'Need at least 2 reports for testing reporter');

    const audit1 = await loadAuditReport(reports[reports.length - 2].filePath);
    const audit2 = await loadAuditReport(reports[reports.length - 1].filePath);

    const diff = compareTwoAudits(audit1, audit2);
    const tempPairPath = path.resolve(REPORTS_DIR, 'test_temp_pair_comparison.xlsx');

    const reporter = new ComparisonReporter();
    await reporter.generatePairComparisonReport(diff, tempPairPath);

    assert.ok(fs.existsSync(tempPairPath), 'Pair comparison workbook should exist');
    const pairWb = new ExcelJS.Workbook();
    await pairWb.xlsx.readFile(tempPairPath);
    const pairSheets = pairWb.worksheets.map(w => w.name);
    assert.ok(pairSheets.includes('Change Summary'));
    assert.ok(pairSheets.includes('Role-wise Changes'));
    assert.ok(pairSheets.includes('Change History'));
    assert.ok(pairSheets.includes('All Roles & Permissions'));
    fs.unlinkSync(tempPairPath);

    const ledgerData = generateMultiDayLedgerData([audit1, audit2]);
    const tempLedgerPath = path.resolve(REPORTS_DIR, 'test_temp_general_ledger.xlsx');
    await reporter.generateGeneralLedgerReport(ledgerData, tempLedgerPath);

    assert.ok(fs.existsSync(tempLedgerPath), 'General ledger workbook should exist');
    const ledgerWb = new ExcelJS.Workbook();
    await ledgerWb.xlsx.readFile(tempLedgerPath);
    const ledgerSheets = ledgerWb.worksheets.map(w => w.name);
    assert.ok(ledgerSheets.includes('Change Summary'));
    assert.ok(ledgerSheets.includes('Role-wise Changes'));
    assert.ok(ledgerSheets.includes('Change History'));
    assert.ok(ledgerSheets.includes('All Roles & Permissions'));
    fs.unlinkSync(tempLedgerPath);
  });

    await testAsync('compare.js: exports runMasterComparison, runPairComparison and runGeneralLedger functional APIs', async () => {
      assert.strictEqual(typeof runMasterComparison, 'function');
      assert.strictEqual(typeof runPairComparison, 'function');
      assert.strictEqual(typeof runGeneralLedger, 'function');
    });
  } finally {
    for (const f of createdTempFixtures) {
      if (fs.existsSync(f)) fs.unlinkSync(f);
    }
  }

  console.log("==========================================");
  console.log(`TEST RESULTS: ${passed} passed, ${failed} failed`);
  console.log("==========================================");

  if (failed > 0) {
    process.exit(1);
  }
}

runTests().catch(err => {
  console.error("Test runner failed:", err);
  process.exit(1);
});
