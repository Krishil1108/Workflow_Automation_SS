import path from 'path';
import { fileURLToPath } from 'url';
import { chromium } from 'playwright';
import settings from './config/settings.js';
import { LoginPage } from './pages/login_page.js';
import { RolesPage } from './pages/roles_page.js';
import { ExcelReporter } from './reports/excel_reporter.js';
import { logger } from './utils/logger.js';

export async function run() {
  const startTime = Date.now();
  logger.info("=".repeat(70));
  logger.info("STARTING INSTAWORKFLOWS ROLE PERMISSIONS AUDIT");
  logger.info("=".repeat(70));

  try {
    settings.validateConfig();
  } catch (e) {
    logger.error(e.message);
    process.exit(1);
  }

  const reportFilepath = settings.getReportFilepath();
  const auditResults = [];
  const rolesFailed = [];
  let totalPermissionsCaptured = 0;

  logger.info(`Launching Chromium browser maximized with native resolution (headless=${settings.HEADLESS})...`);
  const browser = await chromium.launch({
    headless: settings.HEADLESS,
    slowMo: settings.SLOW_MO,
    args: [
      '--start-maximized',
      '--disable-notifications',
      '--disable-infobars',
      '--no-default-browser-check',
    ],
  });

  const context = await browser.newContext({
    noViewport: true,
    ignoreHTTPSErrors: true,
  });
  context.setDefaultTimeout(settings.DEFAULT_TIMEOUT);

  const page = await context.newPage();
  let loginPage = null;
  let masterComparisonResult = null;

  try {
    loginPage = new LoginPage(page);
    await loginPage.navigate(settings.BASE_URL);
    await loginPage.login(settings.USER_EMAIL, settings.USER_PASSWORD);

    const rolesUrl = "https://dev.instaworkflows.com/admin/roles";
    logger.info(`Directly navigating to Roles & Permissions URL: ${rolesUrl}`);
    await page.goto(rolesUrl, { waitUntil: "networkidle", timeout: settings.DEFAULT_TIMEOUT });
    await page.waitForTimeout(1500);

    const rolesPage = new RolesPage(page);
    const allRoles = await rolesPage.getAllRoles();

    if (!allRoles || allRoles.length === 0) {
      logger.error("No roles found in the table. Aborting audit.");
      await loginPage.takeScreenshot("no_roles_found");
      process.exit(1);
    }

    logger.info(`Discovered ${allRoles.length} roles to audit: [${allRoles.join(', ')}]`);

    for (let idx = 0; idx < allRoles.length; idx++) {
      const roleName = allRoles[idx];
      const roleIndex = idx + 1;
      logger.info("-".repeat(60));
      logger.info(`[${roleIndex}/${allRoles.length}] Auditing Role: '${roleName}'`);
      logger.info("-".repeat(60));

      let roleSuccess = false;
      const maxRetries = 2;

      for (let attempt = 1; attempt <= maxRetries; attempt++) {
        try {
          const modal = await rolesPage.openPermissionsForRole(roleName);
          const headerSummary = await modal.parseHeaderSummary();
          const expectedTotal = headerSummary.total_permissions;
          const permissions = await modal.extractAllPermissions(expectedTotal);
          await modal.close();

          const collectedCount = permissions.length;
          const headerTotal = headerSummary.total_permissions || 0;
          const headerSelected = headerSummary.selected_count || 0;

          const checkedCount = permissions.reduce((acc, p) => {
            return acc +
              (p.view_checked ? 1 : 0) +
              (p.create_checked ? 1 : 0) +
              (p.update_checked ? 1 : 0) +
              (p.delete_checked ? 1 : 0);
          }, 0);

          const permsMatch = headerTotal > 0 ? (collectedCount === headerTotal) : true;
          const rightsMatch = headerSelected > 0 ? (checkedCount === headerSelected) : true;

          logger.info(
            `Role '${roleName}' Results: ` +
            `Permissions: ${collectedCount}/${headerTotal} [${permsMatch ? 'PASS' : 'FAIL'}], ` +
            `Checked Rights: ${checkedCount}/${headerSelected} [${rightsMatch ? 'PASS' : 'FAIL'}]`
          );

          auditResults.push({
            role_name: roleName,
            header_summary: headerSummary,
            permissions,
            status: permsMatch && rightsMatch ? "PASS" : "FAIL",
          });

          totalPermissionsCaptured += collectedCount;
          roleSuccess = true;
          break;

        } catch (e) {
          logger.warning(
            `Attempt ${attempt}/${maxRetries} failed for role '${roleName}': ${e.message}`
          );
          try {
            const cancelBtn = page.locator('button:has-text("Cancel"), button[aria-label="Close"]').first();
            if (await cancelBtn.isVisible({ timeout: 1000 })) {
              await cancelBtn.click({ timeout: 1000 });
            }
          } catch (_) {}

          if (attempt === maxRetries) {
            const screenshotFile = await loginPage.takeScreenshot(`error_role_${roleName}`);
            logger.error(
              `Failed to audit role '${roleName}' after ${maxRetries} attempts. ` +
              `Screenshot: ${screenshotFile}`
            );
            rolesFailed.push({ role: roleName, error: e.message });
            auditResults.push({
              role_name: roleName,
              header_summary: { selected_count: 0, total_rights: 0, total_permissions: 0 },
              permissions: [],
              status: "ERROR",
            });
          }
        }
      }
    }

    logger.info("=".repeat(70));
    logger.info("GENERATING AUDIT WORKBOOK");
    logger.info("=".repeat(70));
    const reporter = new ExcelReporter(reportFilepath);
    await reporter.generateReport(auditResults);

    try {
      logger.info("=".repeat(70));
      logger.info("COMPARING MASTER FILE AGAINST ACTUAL SOFTWARE PERMISSIONS");
      logger.info("=".repeat(70));
      const { runMasterComparison } = await import('./compare.js');
      masterComparisonResult = await runMasterComparison(reportFilepath);
    } catch (cmpErr) {
      logger.error(`Master comparison failed: ${cmpErr.message}`, cmpErr);
    }

  } catch (e) {
    logger.critical(`Fatal error during audit execution: ${e.message}`, e);
    if (loginPage) {
      await loginPage.takeScreenshot("fatal_error");
    }
  } finally {
    logger.info("Closing browser context...");
    await context.close().catch(() => {});
    await browser.close().catch(() => {});
  }

  const duration = (Date.now() - startTime) / 1000;
  const rolesProcessed = auditResults.length;
  const rolesFailedCount = rolesFailed.length;

  console.log("\n" + "=".repeat(70));
  console.log("                    AUDIT EXECUTION SUMMARY");
  console.log("=".repeat(70));
  console.log(`  Target Application        : Instaworkflows (${settings.BASE_URL})`);
  console.log(`  Total Roles Processed     : ${rolesProcessed}`);
  console.log(`  Roles Succeeded           : ${rolesProcessed - rolesFailedCount}`);
  console.log(`  Roles Failed              : ${rolesFailedCount}`);
  console.log(`  Total Permissions Extracted: ${totalPermissionsCaptured}`);
  console.log(`  Execution Time            : ${duration.toFixed(2)} seconds`);
  console.log(`  Excel Report Generated    : ${path.resolve(reportFilepath)}`);
  if (masterComparisonResult?.outputPath) {
    const cmpStatus = masterComparisonResult.masterDiff?.hasChanges
      ? `CHANGES FOUND (${masterComparisonResult.masterDiff.stats.totalChangesCount})`
      : 'NO CHANGES (ALL GREEN)';
    console.log(`  Master Comparison Result  : ${cmpStatus}`);
    console.log(`  Comparison Excel Generated: ${path.resolve(masterComparisonResult.outputPath)}`);
  }
  if (rolesFailed.length > 0) {
    console.log("\n  Failed Roles:");
    for (const f of rolesFailed) {
      console.log(`    - ${f.role}: ${f.error}`);
    }
  }
  console.log("=".repeat(70) + "\n");
}

const __filename = fileURLToPath(import.meta.url);

if (process.argv[1] && (
  path.resolve(process.argv[1]) === __filename ||
  process.argv[1].endsWith('run_audit.js') ||
  process.argv[1].endsWith('run_audit')
)) {
  run().catch((err) => {
    logger.critical(`Unhandled rejection: ${err.message}`, err);
    process.exit(1);
  });
}

export default run;
