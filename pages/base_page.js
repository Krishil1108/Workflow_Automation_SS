import path from 'path';
import { DEFAULT_TIMEOUT, SCREENSHOTS_DIR } from '../config/settings.js';
import { logger } from '../utils/logger.js';

export class BasePage {
  constructor(page) {
    this.page = page;
    this.defaultTimeout = DEFAULT_TIMEOUT;
    this.default_timeout = DEFAULT_TIMEOUT;
  }

  async takeScreenshot(namePrefix) {
    const pad = (n) => String(n).padStart(2, '0');
    const now = new Date();
    const timestamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}_${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
    const safeName = namePrefix.replace(/[^a-zA-Z0-9-_]/g, '_');
    const filePath = path.join(SCREENSHOTS_DIR, `${safeName}_${timestamp}.png`);

    try {
      await this.page.screenshot({ path: filePath, fullPage: true });
      logger.info(`Screenshot saved: ${filePath}`);
    } catch (e) {
      logger.error(`Failed to capture screenshot '${namePrefix}': ${e.message}`);
    }
    return filePath;
  }

  async take_screenshot(namePrefix) {
    return this.takeScreenshot(namePrefix);
  }

  async safeClick(locator, retries = 2, timeout = null) {
    const waitTimeout = timeout || this.defaultTimeout;
    let lastError = null;

    for (let attempt = 1; attempt <= retries + 1; attempt++) {
      try {
        await locator.waitFor({ state: 'visible', timeout: waitTimeout });
        await locator.scrollIntoViewIfNeeded({ timeout: waitTimeout });
        await locator.click({ timeout: waitTimeout });
        return;
      } catch (e) {
        lastError = e;
        logger.warning(`Click attempt ${attempt}/${retries + 1} failed: ${e.message}`);
      }

      if (attempt <= retries) {
        await this.page.waitForTimeout(500);
      }
    }

    await this.takeScreenshot('click_failure');
    throw new Error(`Failed to click element: ${locator}. Cause: ${lastError ? lastError.message : 'Timeout'}`);
  }

  async safe_click(locator, retries = 2, timeout = null) {
    return this.safeClick(locator, retries, timeout);
  }

  async safeFill(locator, text, timeout = null) {
    const waitTimeout = timeout || this.defaultTimeout;
    await locator.waitFor({ state: 'visible', timeout: waitTimeout });
    await locator.fill(text, { timeout: waitTimeout });
  }

  async safe_fill(locator, text, timeout = null) {
    return this.safeFill(locator, text, timeout);
  }

  async waitForVisible(locator, timeout = null) {
    await locator.waitFor({ state: 'visible', timeout: timeout || this.defaultTimeout });
  }

  async wait_for_visible(locator, timeout = null) {
    return this.waitForVisible(locator, timeout);
  }

  async waitForHidden(locator, timeout = null) {
    await locator.waitFor({ state: 'hidden', timeout: timeout || this.defaultTimeout });
  }

  async wait_for_hidden(locator, timeout = null) {
    return this.waitForHidden(locator, timeout);
  }
}

export default BasePage;
