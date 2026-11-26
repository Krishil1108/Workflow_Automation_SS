export const LOGIN_LOCATORS = {
  emailInput: '#email, input[name="email"], input[type="email"]',
  continueButtonRole: /^(Continue|Next)$/i,
  continueButtonFallback: 'button:has-text("Continue")',
  passwordInput: '#password, input[name="password"], input[type="password"]',
  loginSubmitButtonRole: /^(Log In|Login|Sign In|Submit)$/i,
  loginSubmitButtonFallback: 'button[type="submit"]',
  errorAlert: '[role="alert"], .ant-notification-notice-error',
};

export default LOGIN_LOCATORS;
