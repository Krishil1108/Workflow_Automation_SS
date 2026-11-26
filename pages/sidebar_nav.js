import { BasePage } from './base_page.js';
import { logger } from '../utils/logger.js';
import { SIDEBAR_LOCATORS } from '../locators/index.js';

export class SidebarNav extends BasePage {
  constructor(page) {
    super(page);

    this.sidebarContainer = this.page.locator(SIDEBAR_LOCATORS.sidebarContainer).first();
    this.sidebar_container = this.sidebarContainer;

    this.administrationItem = this.page
      .getByRole('link', { name: SIDEBAR_LOCATORS.administrationName })
      .or(this.page.getByRole('button', { name: SIDEBAR_LOCATORS.administrationName }))
      .or(this.page.locator(SIDEBAR_LOCATORS.administrationSelector))
      .first();
    this.administration_item = this.administrationItem;

    this.mastersItem = this.page
      .getByRole('link', { name: SIDEBAR_LOCATORS.mastersName })
      .or(this.page.getByRole('button', { name: SIDEBAR_LOCATORS.mastersName }))
      .or(this.page.locator(SIDEBAR_LOCATORS.mastersSelector))
      .first();
    this.masters_item = this.mastersItem;

    this.rolesPermissionsItem = this.page
      .getByRole('link', { name: SIDEBAR_LOCATORS.rolesPermissionsName })
      .or(this.page.getByRole('button', { name: SIDEBAR_LOCATORS.rolesPermissionsName }))
      .or(this.page.locator(SIDEBAR_LOCATORS.rolesPermissionsSelector))
      .first();
    this.roles_permissions_item = this.rolesPermissionsItem;
  }

  async navigateToRolesAndPermissions() {
    logger.info("Navigating to Administration > Masters > Roles and Permissions...");

    await this._clickAndExpandIfNeeded(this.administrationItem, this.mastersItem, "Administration");
    await this._clickAndExpandIfNeeded(this.mastersItem, this.rolesPermissionsItem, "Masters");

    logger.info("Clicking 'Roles and Permissions'...");
    await this.safeClick(this.rolesPermissionsItem);

    try {
      await this.page.waitForLoadState("networkidle", { timeout: this.defaultTimeout });
    } catch (_) {}
    logger.info("Navigated to Roles and Permissions successfully.");
  }

  async navigate_to_roles_and_permissions() {
    return this.navigateToRolesAndPermissions();
  }

  async _clickAndExpandIfNeeded(itemLocator, childLocator, itemName) {
    try {
      if (await childLocator.isVisible({ timeout: 1000 })) {
        logger.debug(`'${itemName}' submenu is already expanded.`);
        return;
      }
    } catch (_) {}

    logger.info(`Expanding menu item: '${itemName}'...`);
    await this.safeClick(itemLocator);

    try {
      await childLocator.waitFor({ state: "visible", timeout: 5000 });
    } catch (_) {
      logger.debug(`Child not visible yet, re-clicking '${itemName}'...`);
      await this.safeClick(itemLocator);
      await childLocator.waitFor({ state: "visible", timeout: this.defaultTimeout });
    }
  }

  async _click_and_expand_if_needed(itemLocator, childLocator, itemName) {
    return this._clickAndExpandIfNeeded(itemLocator, childLocator, itemName);
  }
}

export default SidebarNav;
