import { BasePage } from './base_page.js';
import { PermissionsModal } from './permissions_modal.js';
import { logger } from '../utils/logger.js';
import { ROLES_LOCATORS } from '../locators/index.js';

export class RolesPage extends BasePage {
  constructor(page) {
    super(page);

    this.tableContainer = this.page.locator(ROLES_LOCATORS.tableContainer).first();
    this.table_container = this.tableContainer;

    this.tableRows = this.page.locator(ROLES_LOCATORS.tableRows);
    this.table_rows = this.tableRows;

    this.paginationFooter = this.page.locator(ROLES_LOCATORS.paginationFooter).last();
    this.pagination_footer = this.paginationFooter;

    this.nextButton = this.page
      .getByRole('button', { name: ROLES_LOCATORS.nextButtonRoleName })
      .or(this.page.locator(ROLES_LOCATORS.nextButton))
      .first();
    this.next_button = this.nextButton;

    this.prevButton = this.page
      .getByRole('button', { name: ROLES_LOCATORS.prevButtonRoleName })
      .or(this.page.locator(ROLES_LOCATORS.prevButton))
      .first();
    this.prev_button = this.prevButton;
  }

  async waitForTableLoaded() {
    logger.info("Waiting for Roles table to load...");
    await this.tableContainer.waitFor({ state: "visible", timeout: this.defaultTimeout });
    try {
      await this.page.waitForLoadState("networkidle", { timeout: this.defaultTimeout });
    } catch (_) { }
    await this.tableRows.first().waitFor({ state: "visible", timeout: this.defaultTimeout });
    logger.info("Roles table loaded successfully.");
  }

  async wait_for_table_loaded() {
    return this.waitForTableLoaded();
  }

  async getAllRoles() {
    logger.info("Scanning all pagination pages to collect all roles...");
    await this.waitForTableLoaded();

    const collectedRoles = [];
    let pageNum = 1;

    while (true) {
      logger.info(`Reading roles on page ${pageNum}...`);
      await this.tableRows.first().waitFor({ state: "visible", timeout: this.defaultTimeout });
      const rowCount = await this.tableRows.count();

      for (let i = 0; i < rowCount; i++) {
        const row = this.tableRows.nth(i);
        const roleName = await this._extractRoleNameFromRow(row);
        if (roleName && !collectedRoles.includes(roleName)) {
          collectedRoles.push(roleName);
        }
      }

      if (await this._isNextButtonAvailable()) {
        logger.info(`Clicking 'Next' page from page ${pageNum}...`);
        await this._clickNextPage();
        pageNum++;
        try {
          await this.page.waitForLoadState("networkidle", { timeout: this.defaultTimeout });
        } catch (_) { }
      } else {
        logger.info("Reached the last page of roles.");
        break;
      }
    }

    logger.info(`Total roles found across all pages: ${collectedRoles.length} -> [${collectedRoles.join(', ')}]`);
    await this._navigateToFirstPage();
    return collectedRoles;
  }

  async get_all_roles() {
    return this.getAllRoles();
  }

  async openPermissionsForRole(targetRoleName) {
    logger.info(`Opening permissions modal for role: '${targetRoleName}'...`);
    const row = await this._findRoleRow(targetRoleName);
    if (!row) {
      throw new Error(`Role '${targetRoleName}' could not be found on any table page!`);
    }

    const actionBtn = this._getPermissionsButtonForRow(row);
    await this.safeClick(actionBtn);

    const modal = new PermissionsModal(this.page, targetRoleName);
    await modal.waitUntilOpen();
    return modal;
  }

  async open_permissions_for_role(targetRoleName) {
    return this.openPermissionsForRole(targetRoleName);
  }

  async _extractRoleNameFromRow(row) {
    const cells = row.locator("td, [role='cell']");
    const cellCount = await cells.count();
    if (cellCount > 0) {
      for (let cellIdx = 0; cellIdx < Math.min(cellCount, 3); cellIdx++) {
        const text = (await cells.nth(cellIdx).innerText()).trim();
        if (text && !/^\d+$/.test(text)) {
          const lines = text.split("\n").map(l => l.trim()).filter(Boolean);
          if (lines.length > 0) {
            return lines[0];
          }
        }
      }
    }
    const rowText = await row.innerText();
    return rowText.split("\t")[0].trim();
  }

  async _extract_role_name_from_row(row) {
    return this._extractRoleNameFromRow(row);
  }

  async _findRoleRow(targetRoleName) {
    const target = targetRoleName.trim().toLowerCase();

    for (let p = 0; p < 15; p++) {
      const rowCount = await this.tableRows.count();
      for (let i = 0; i < rowCount; i++) {
        const row = this.tableRows.nth(i);
        const cells = row.locator("td");
        const cellCount = await cells.count();
        const c0 = cellCount > 0 ? (await cells.first().innerText()).trim().toLowerCase() : '';
        const c1 = cellCount > 1 ? (await cells.nth(1).innerText()).trim().toLowerCase() : '';
        if (target === c0 || target === c1 || target.includes(c0) || c0.includes(target)) {
          return row;
        }
      }

      if (await this._isNextButtonAvailable()) {
        await this._clickNextPage();
        try {
          await this.page.waitForLoadState("networkidle", { timeout: this.defaultTimeout });
        } catch (_) { }
      } else {
        break;
      }
    }

    await this._navigateToFirstPage();
    const finalRowCount = await this.tableRows.count();
    for (let i = 0; i < finalRowCount; i++) {
      const row = this.tableRows.nth(i);
      const cells = row.locator("td");
      const cellCount = await cells.count();
      const c0 = cellCount > 0 ? (await cells.first().innerText()).trim().toLowerCase() : '';
      const c1 = cellCount > 1 ? (await cells.nth(1).innerText()).trim().toLowerCase() : '';
      if (target === c0 || target === c1 || target.includes(c0) || c0.includes(target)) {
        return row;
      }
    }

    return null;
  }

  async _find_role_row(targetRoleName) {
    return this._findRoleRow(targetRoleName);
  }

  _getPermissionsButtonForRow(row) {
    return row.locator(ROLES_LOCATORS.permissionsButton).first();
  }

  _get_permissions_button_for_row(row) {
    return this._getPermissionsButtonForRow(row);
  }

  async _isNextButtonAvailable() {
    try {
      if (!await this.nextButton.isVisible({ timeout: 1000 })) return false;
      if (await this.nextButton.isDisabled()) return false;
      if ((await this.nextButton.getAttribute("aria-disabled")) === "true") return false;
      const classes = (await this.nextButton.getAttribute("class")) || "";
      if (classes.includes("disabled") || classes.includes("ant-pagination-disabled")) return false;
      return true;
    } catch (_) {
      return false;
    }
  }

  async _is_next_button_available() {
    return this._isNextButtonAvailable();
  }

  async _clickNextPage() {
    await this.safeClick(this.nextButton);
  }

  async _click_next_page() {
    return this._clickNextPage();
  }

  async _navigateToFirstPage() {
    logger.debug("Navigating back to the first page...");
    const page1Btn = this.page.locator(ROLES_LOCATORS.page1Target).first();

    if (await page1Btn.count() > 0 && await page1Btn.isVisible()) {
      try {
        await this.safeClick(page1Btn, 1, 2000);
        try {
          await this.page.waitForLoadState("networkidle", { timeout: this.defaultTimeout });
        } catch (_) { }
        return;
      } catch (_) { }
    }

    for (let i = 0; i < 15; i++) {
      try {
        if (!await this.prevButton.isVisible({ timeout: 500 })) break;
        if (await this.prevButton.isDisabled() || (await this.prevButton.getAttribute("aria-disabled")) === "true") break;
        const classes = (await this.prevButton.getAttribute("class")) || "";
        if (classes.includes("disabled") || classes.includes("ant-pagination-disabled")) break;
        await this.safeClick(this.prevButton, 1, 2000);
        await this.page.waitForTimeout(200);
      } catch (_) {
        break;
      }
    }
    try {
      await this.page.waitForLoadState("networkidle", { timeout: this.defaultTimeout });
    } catch (_) { }
  }

  async _navigate_to_first_page() {
    return this._navigateToFirstPage();
  }
}

export default RolesPage;
