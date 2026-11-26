export const SIDEBAR_LOCATORS = {
  sidebarContainer: 'aside, nav, .sidebar',
  administrationName: /^Administration$/i,
  administrationSelector: ':is(aside, nav, .sidebar) :is(a, button, span):has-text("Administration")',
  mastersName: /^Masters$/i,
  mastersSelector: ':is(aside, nav, .sidebar) :is(a, button, span):has-text("Masters")',
  rolesPermissionsName: /^Roles\s*(&|and)\s*Permissions$/i,
  rolesPermissionsSelector: ':is(aside, nav, .sidebar) :is(a, button, span):has-text("Roles")',
};

export default SIDEBAR_LOCATORS;
