import { BasePage } from './base_page.js';
import { logger } from '../utils/logger.js';
import { LOGIN_LOCATORS, DASHBOARD_LOCATORS, SIDEBAR_LOCATORS } from '../locators/index.js';

export class LoginError extends Error {
  constructor(message) {
    super(message);
    this.name = 'LoginError';
  }
}

export class LoginPage extends BasePage {
  constructor(page) {
    super(page);

    this.emailInput = this.page.locator(LOGIN_LOCATORS.emailInput).first();
    this.email_input = this.emailInput;

    this.continueButton = this.page
      .getByRole('button', { name: LOGIN_LOCATORS.continueButtonRole })
      .or(this.page.locator(LOGIN_LOCATORS.continueButtonFallback))
      .first();
    this.continue_button = this.continueButton;

    this.passwordInput = this.page.locator(LOGIN_LOCATORS.passwordInput).first();
    this.password_input = this.passwordInput;

    this.loginSubmitButton = this.page
      .getByRole('button', { name: LOGIN_LOCATORS.loginSubmitButtonRole })
      .or(this.page.locator(LOGIN_LOCATORS.loginSubmitButtonFallback))
      .first();
    this.login_submit_button = this.loginSubmitButton;

    this.dashboardIndicator = this.page
      .locator(DASHBOARD_LOCATORS.container)
      .or(this.page.locator(SIDEBAR_LOCATORS.sidebarContainer))
      .or(this.page.getByText(DASHBOARD_LOCATORS.headingText))
      .first();
    this.dashboard_indicator = this.dashboardIndicator;

    this.errorAlert = this.page.locator(LOGIN_LOCATORS.errorAlert).first();
    this.error_alert = this.errorAlert;
  }

  async navigate(url) {
    logger.info(`Navigating to login URL: ${url}`);
    await this.page.goto(url, { waitUntil: 'networkidle', timeout: this.defaultTimeout });
  }

  async login(email, password) {
    logger.info("Starting two-step login flow...");

    try {
      logger.info(`Entering user email: ${email}`);
      await this.safeFill(this.emailInput, email);

      logger.info("Clicking 'Continue' button...");
      await this.safeClick(this.continueButton);

      logger.info("Waiting for password input to become visible...");
      await this.safeFill(this.passwordInput, password);

      logger.info("Submitting login credentials...");
      await this.safeClick(this.loginSubmitButton);

      logger.info("Waiting for dashboard or side panel to load...");
      try {
        await this.page.waitForLoadState("networkidle", { timeout: this.defaultTimeout });
      } catch (_) { }
      await this.dashboardIndicator.waitFor({ state: 'visible', timeout: this.defaultTimeout });
      logger.info("Login succeeded! Dashboard is visible.");

    } catch (e) {
      let errorText = '';
      try {
        if (await this.errorAlert.isVisible({ timeout: 2000 })) {
          errorText = (await this.errorAlert.innerText()).trim();
        }
      } catch (_) { }

      const screenshotPath = await this.takeScreenshot("login_failure");
      const msg = `Login failed! ${errorText ? errorText : e.message}. Screenshot saved at ${screenshotPath}`;
      logger.error(msg);
      throw new LoginError(msg);
    }
  }
}

export default LoginPage;
