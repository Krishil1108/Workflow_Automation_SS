export const PERMISSIONS_MODAL_LOCATORS = {
  modalContainer: '[role="dialog"], .ant-modal-content, .fixed.inset-0 > div',
  modalFilterCancel: 'Cancel',
  modalFilterPermissions: /Permissions/i,
  headerSummaryPattern: /\b\d+\s+of\s+\d+\s+selected/i,
  headerFullPattern: /(\d+)\s+of\s+(\d+)\s+selected.*?(\d+)\s+Permissions/is,
  cancelButtonRoleName: /^Cancel$/i,
  cancelButton: 'button:has-text("Cancel")',
  closeXButton: 'button[aria-label="Close"], button.close',
  scrollContainers: '.overflow-y-auto, .overflow-auto, .ant-modal-body, .ant-table-body',
  tableHeaderRow: 'thead tr, table tr:has(th)',
  forbiddenButtons: ['save', 'save permissions', 'select all', 'clear all', 'submit', 'apply'],
};

export default PERMISSIONS_MODAL_LOCATORS;
