export const ROLES_LOCATORS = {
  tableContainer: 'table, [role="table"], .ant-table',
  tableRows: 'table tbody tr, .ant-table-tbody > tr',
  permissionsButtonRoleName: /^Permissions$/i,
  permissionsButton: 'button:has-text("Permissions"), a:has-text("Permissions")',
  paginationFooter: '.pagination, .ant-pagination',
  nextButtonRoleName: /^(Next|>|»)$/i,
  nextButton: 'button:has-text("Next"), li.ant-pagination-next',
  prevButtonRoleName: /^(Previous|<|«)$/i,
  prevButton: 'button:has-text("Previous"), li.ant-pagination-prev',
  page1Target: 'a:has-text("1"), button:has-text("1"), li[title="1"]',
  getPageButton: (pageNum) => `a:has-text("${pageNum}"), button:has-text("${pageNum}"), li[title="${pageNum}"]`,
  getRoleRowByName: (roleName) => `tr:has-text("${roleName}")`,
};

export default ROLES_LOCATORS;
