export * from './common_locators.js';
export * from './login_locators.js';
export * from './dashboard_locators.js';
export * from './sidebar_locators.js';
export * from './roles_locators.js';
export * from './permissions_locators.js';

import COMMON_LOCATORS from './common_locators.js';
import LOGIN_LOCATORS from './login_locators.js';
import DASHBOARD_LOCATORS from './dashboard_locators.js';
import SIDEBAR_LOCATORS from './sidebar_locators.js';
import ROLES_LOCATORS from './roles_locators.js';
import PERMISSIONS_MODAL_LOCATORS from './permissions_locators.js';

export const LOCATORS = {
  common: COMMON_LOCATORS,
  login: LOGIN_LOCATORS,
  dashboard: DASHBOARD_LOCATORS,
  sidebar: SIDEBAR_LOCATORS,
  roles: ROLES_LOCATORS,
  permissions: PERMISSIONS_MODAL_LOCATORS,
};

export default LOCATORS;
