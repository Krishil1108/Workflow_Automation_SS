import { BasePage } from './base_page.js';
import { logger } from '../utils/logger.js';
import { PERMISSIONS_MODAL_LOCATORS } from '../locators/index.js';

export class PermissionsModal extends BasePage {
  static FORBIDDEN_BUTTONS = PERMISSIONS_MODAL_LOCATORS.forbiddenButtons;

  constructor(page, roleName) {
    super(page);
    this.roleName = roleName;
    this.role_name = roleName;

    this.modalContainer = this.page
      .locator(PERMISSIONS_MODAL_LOCATORS.modalContainer)
      .filter({ hasText: PERMISSIONS_MODAL_LOCATORS.modalFilterCancel })
      .filter({ hasText: PERMISSIONS_MODAL_LOCATORS.modalFilterPermissions })
      .last();
    this.modal_container = this.modalContainer;

    this.headerSummaryLocator = this.modalContainer
      .getByText(PERMISSIONS_MODAL_LOCATORS.headerSummaryPattern)
      .or(this.modalContainer.locator('div, p, span, h4, h5, h6').filter({ hasText: PERMISSIONS_MODAL_LOCATORS.headerSummaryPattern }))
      .first();
    this.header_summary_locator = this.headerSummaryLocator;

    this.cancelButton = this.modalContainer
      .getByRole('button', { name: PERMISSIONS_MODAL_LOCATORS.cancelButtonRoleName })
      .or(this.modalContainer.locator(PERMISSIONS_MODAL_LOCATORS.cancelButton))
      .first();
    this.cancel_button = this.cancelButton;

    this.closeXButton = this.modalContainer
      .locator(PERMISSIONS_MODAL_LOCATORS.closeXButton)
      .first();
    this.close_x_button = this.closeXButton;
  }

  async waitUntilOpen() {
    logger.info(`Waiting for Permissions modal for role '${this.roleName}' to appear...`);
    await this.modalContainer.waitFor({ state: 'visible', timeout: this.defaultTimeout });
    try {
      await this.headerSummaryLocator.waitFor({ state: 'visible', timeout: 10000 });
    } catch (_) { }
    try {
      await this.page.waitForLoadState('networkidle', { timeout: this.defaultTimeout });
    } catch (_) { }
    logger.info(`Modal for '${this.roleName}' is open.`);
  }

  async wait_until_open() {
    return this.waitUntilOpen();
  }

  async parseHeaderSummary() {
    try {
      await this.headerSummaryLocator.waitFor({ state: 'visible', timeout: 5000 });
      const text = (await this.headerSummaryLocator.innerText()).trim();
      logger.info(`Header summary text found: '${text}'`);

      const match = text.match(PERMISSIONS_MODAL_LOCATORS.headerFullPattern);
      if (match) {
        const result = {
          selected_count: parseInt(match[1], 10),
          total_rights: parseInt(match[2], 10),
          total_permissions: parseInt(match[3], 10),
        };
        logger.info(`Parsed header summary: ${JSON.stringify(result)}`);
        return result;
      }
    } catch (e) {
      logger.warning(`Could not read header summary: ${e.message}`);
    }

    return { selected_count: 0, total_rights: 0, total_permissions: 0 };
  }

  async parse_header_summary() {
    return this.parseHeaderSummary();
  }

  async extractAllPermissions(expectedTotal = null) {
    logger.info(`Starting incremental scroll & extraction for role: '${this.roleName}'...`);

    const scrollContainer = await this._findScrollContainer();
    const colIndices = await this._detectColumnIndices();

    const collectedRows = new Map();
    let consecutiveNoNewRows = 0;
    let scrollAttempt = 0;
    const maxScrollAttempts = 150;

    try {
      await scrollContainer.evaluate((el) => { el.scrollTop = 0; });
      await this.page.waitForTimeout(200);
    } catch (_) { }

    while (scrollAttempt < maxScrollAttempts) {
      scrollAttempt++;

      const newRowsCount = await this._extractVisibleRows(collectedRows, colIndices);
      const currentCount = collectedRows.size;

      if (expectedTotal && currentCount >= expectedTotal) {
        logger.info(`Reached expected total permissions (${currentCount}/${expectedTotal}). Extraction complete.`);
        break;
      }

      if (newRowsCount === 0) {
        consecutiveNoNewRows++;
      } else {
        consecutiveNoNewRows = 0;
      }

      if (consecutiveNoNewRows >= 2) {
        logger.info("No new rows found after 2 consecutive scrolls. Reached end of table.");
        break;
      }

      const isAtBottom = await this._scrollDown(scrollContainer);
      if (isAtBottom && consecutiveNoNewRows >= 1) {
        await this._extractVisibleRows(collectedRows, colIndices);
        break;
      }

      await this.page.waitForTimeout(150);
    }

    const resultList = Array.from(collectedRows.values());
    logger.info(`Completed extraction for '${this.roleName}': captured ${resultList.length} unique permissions.`);
    return resultList;
  }

  async extract_all_permissions(expectedTotal = null) {
    return this.extractAllPermissions(expectedTotal);
  }

  async close() {
    logger.info(`Closing Permissions modal for '${this.roleName}' (READ-ONLY safety)...`);

    let closeTarget = null;
    if (await this.cancelButton.count() > 0 && await this.cancelButton.isVisible()) {
      closeTarget = this.cancelButton;
    } else if (await this.closeXButton.count() > 0 && await this.closeXButton.isVisible()) {
      closeTarget = this.closeXButton;
    } else {
      closeTarget = this.modalContainer.locator(PERMISSIONS_MODAL_LOCATORS.cancelButton).first();
    }

    const btnText = ((await closeTarget.innerText()) || '').trim().toLowerCase();
    for (const forbidden of PermissionsModal.FORBIDDEN_BUTTONS) {
      if (forbidden === btnText || (btnText.includes(forbidden) && !btnText.includes('cancel'))) {
        throw new Error(`CRITICAL READ-ONLY SAFETY ERROR: Attempted to click a forbidden modifying button: '${btnText}'!`);
      }
    }

    logger.info(`Safely clicking modal close button: '${btnText || 'cancel/close'}'`);
    await this.safeClick(closeTarget);

    try {
      await this.modalContainer.waitFor({ state: 'hidden', timeout: 5000 });
    } catch (_) {
      try {
        if (await this.closeXButton.isVisible({ timeout: 1000 })) {
          await this.safeClick(this.closeXButton);
          await this.modalContainer.waitFor({ state: 'hidden', timeout: 5000 });
        }
      } catch (_) { }
    }

    logger.info(`Modal for '${this.roleName}' closed successfully.`);
  }

  async _findScrollContainer() {
    const candidates = [
      this.modalContainer.locator(PERMISSIONS_MODAL_LOCATORS.scrollContainers),
      this.modalContainer.locator('table').locator('..'),
      this.modalContainer.locator('div:has(table)').last(),
    ];

    for (const candidate of candidates) {
      if (await candidate.count() > 0 && await candidate.first().isVisible()) {
        return candidate.first();
      }
    }
    return this.modalContainer;
  }

  async _detectColumnIndices() {
    const defaultIndices = { name: 0, role: 1, path: 2, view: 3, create: 4, update: 5, delete: 6 };

    try {
      const headerRow = this.modalContainer.locator(PERMISSIONS_MODAL_LOCATORS.tableHeaderRow).first();
      if (await headerRow.count() > 0) {
        const headers = headerRow.locator('th, td');
        const count = await headers.count();
        if (count >= 5) {
          const detected = {};
          for (let i = 0; i < count; i++) {
            const hText = (await headers.nth(i).innerText()).trim().toLowerCase();
            if (hText.includes('name') || hText.includes('permission')) detected.name = i;
            else if (hText.includes('role')) detected.role = i;
            else if (hText.includes('path') || hText.includes('url')) detected.path = i;
            else if (hText === 'view' || hText.startsWith('view')) detected.view = i;
            else if (hText === 'create' || hText.startsWith('create')) detected.create = i;
            else if (hText === 'update' || hText.startsWith('update')) detected.update = i;
            else if (hText === 'delete' || hText.startsWith('delete')) detected.delete = i;
          }
          return { ...defaultIndices, ...detected };
        }
      }
    } catch (_) { }

    return defaultIndices;
  }

  async _extractVisibleRows(collectedRows, colIndices) {
    try {
      const extractedRows = await this.modalContainer.evaluate((modalEl, indices) => {
        const rows = modalEl.querySelectorAll('tbody tr, table tr:not(:has(th))');
        const data = [];
        const domOccCounts = {};

        for (const row of rows) {
          const cells = row.querySelectorAll('td');
          if (cells.length < 4) continue;

          const getText = (idx) => (idx != null && cells[idx]) ? cells[idx].textContent.replace(/\s+/g, ' ').trim() : '';

          const checkCell = (idx) => {
            if (idx == null || !cells[idx]) return { checked: false, disabled: false };
            const cell = cells[idx];
            const chk = cell.querySelector('input[type="checkbox"]');
            if (chk) return { checked: chk.checked, disabled: chk.disabled };
            const antChk = cell.querySelector('.ant-checkbox');
            if (antChk) {
              return {
                checked: antChk.classList.contains('ant-checkbox-checked'),
                disabled: antChk.classList.contains('ant-checkbox-disabled')
              };
            }
            const ariaChk = cell.querySelector('[role="checkbox"]');
            if (ariaChk) {
              return {
                checked: ariaChk.getAttribute('aria-checked') === 'true',
                disabled: ariaChk.getAttribute('aria-disabled') === 'true'
              };
            }
            return { checked: false, disabled: false };
          };

          const permName = getText(indices.name);
          const roleVal = getText(indices.role);
          const pathVal = getText(indices.path);

          if (!permName || permName.toLowerCase() === 'permission name') continue;

          const baseKey = `${permName}::${pathVal}`;
          domOccCounts[baseKey] = (domOccCounts[baseKey] || 0) + 1;

          const viewState = checkCell(indices.view);
          const createState = checkCell(indices.create);
          const updateState = checkCell(indices.update);
          const deleteState = checkCell(indices.delete);

          data.push({
            permName,
            roleVal,
            pathVal,
            occurrence: domOccCounts[baseKey],
            viewChecked: viewState.checked,
            viewDisabled: viewState.disabled,
            createChecked: createState.checked,
            createDisabled: createState.disabled,
            updateChecked: updateState.checked,
            updateDisabled: updateState.disabled,
            deleteChecked: deleteState.checked,
            deleteDisabled: deleteState.disabled,
          });
        }
        return data;
      }, colIndices);

      if (extractedRows && extractedRows.length > 0) {
        let addedCount = 0;
        for (const item of extractedRows) {
          const dedupeKey = `${item.permName}::${item.pathVal}#${item.occurrence}`;
          if (!collectedRows.has(dedupeKey)) {
            const rightsList = [];
            if (item.viewChecked) rightsList.push('View');
            if (item.createChecked) rightsList.push('Create');
            if (item.updateChecked) rightsList.push('Update');
            if (item.deleteChecked) rightsList.push('Delete');

            const permRecord = {
              role: this.roleName,
              permission_name: item.permName,
              permissionName: item.permName,
              path: item.pathVal,
              occurrence: item.occurrence,
              view: item.viewChecked ? 'Yes' : (item.viewDisabled ? 'Disabled' : 'No'),
              create: item.createChecked ? 'Yes' : (item.createDisabled ? 'Disabled' : 'No'),
              update: item.updateChecked ? 'Yes' : (item.updateDisabled ? 'Disabled' : 'No'),
              delete: item.deleteChecked ? 'Yes' : (item.deleteDisabled ? 'Disabled' : 'No'),
              view_checked: item.viewChecked,
              viewChecked: item.viewChecked,
              create_checked: item.createChecked,
              createChecked: item.createChecked,
              update_checked: item.updateChecked,
              updateChecked: item.updateChecked,
              delete_checked: item.deleteChecked,
              deleteChecked: item.deleteChecked,
              rights_granted: rightsList.length > 0 ? rightsList.join(', ') : 'None',
              rightsGranted: rightsList.length > 0 ? rightsList.join(', ') : 'None',
              has_no_rights: rightsList.length === 0,
              hasNoRights: rightsList.length === 0,
              has_delete: item.deleteChecked,
              hasDelete: item.deleteChecked,
              inconsistent_view: (item.createChecked || item.updateChecked) && !item.viewChecked,
              inconsistentView: (item.createChecked || item.updateChecked) && !item.viewChecked,
            };

            collectedRows.set(dedupeKey, permRecord);
            addedCount++;
          }
        }
        return addedCount;
      }
    } catch (_) { }

    return 0;
  }

  async _scrollDown(scrollContainer) {
    try {
      const scrollResult = await scrollContainer.evaluate((el) => {
        const prevTop = el.scrollTop;
        const scrollStep = Math.max(Math.floor(el.clientHeight * 0.75), 200);
        el.scrollTop += scrollStep;
        const atBottom = el.scrollTop + el.clientHeight >= el.scrollHeight - 5;
        return { previous: prevTop, current: el.scrollTop, atBottom };
      });

      return scrollResult.atBottom || (scrollResult.current === scrollResult.previous);
    } catch (_) {
      try {
        await this.page.keyboard.press('PageDown');
        return false;
      } catch (_) {
        return true;
      }
    }
  }
}

export default PermissionsModal;
