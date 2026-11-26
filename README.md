# Instaworkflows Role Permissions Audit Automation (Playwright JS)

A production-grade, read-only Playwright JavaScript (Node.js) test automation suite designed to audit role permissions in **Instaworkflows**, compare historical permissions day-over-day across any selected dates, and export comprehensive findings into formatted Excel workbooks.

---

## 🎯 Audit Goals & Features

1. **Two-Step Login**: Automated authentication handling separate email and password submission screens with explicit wait states (no fixed sleeps).
2. **Dynamic Sidebar Navigation**: Safe expansion and traversal of `Administration > Masters > Roles and Permissions`.
3. **Full Pagination Support**: Handles single and multi-page role tables automatically.
4. **Incremental Virtualized Scroll & High-Performance Extraction**: Extracts all permissions (e.g. 60+ rows) deduplicated by `(Permission Name + Path)` with in-browser DOM evaluation for sub-second extraction per role.
5. **Strict READ-ONLY Guarantee**: Never modifies any permissions. Modal closure strictly targets `Cancel` or `X`; destructive action buttons (`Save`, `Save Permissions`, `Select All`, `Clear All`) are strictly blacklisted.
6. **Centralized Generic Locators**: All CSS, XPath, text, and role selectors are organized into a dedicated `locators/` directory for maintainability.
7. **Day-over-Day Historical Comparison Engine**:
   - Compare any two audit days (e.g. Day 1 vs Day 2, or any 2 days out of 14+ monthly downloads).
   - Generates a downloadable **Pair Comparison Excel Report** with role scorecards, added permissions, removed permissions, modified rights, and risk changes.
8. **Multi-Day General Permission Comparison Ledger**:
   - Aggregates all downloaded audit sheets across the month into a unified **General Ledger**.
   - Features a multi-day timeline, role rights trend matrix, master permissions ledger tracking rights progression over time, and an anomaly history ledger.

---

## 📁 Project Architecture (Page Object Model)

```
Workflow-Automation/
│
├── .env                              # Environment secrets and browser configuration
├── .env.example                      # Template configuration file
├── package.json                      # Node.js project manifest & scripts
├── run_audit.js                      # Main end-to-end audit runner
├── compare.js                        # Historical comparison and general ledger CLI runner
├── index.js                          # Root module re-exports
├── README.md                         # Project documentation
│
├── locators/                         # Centralized generic UI locators
│   ├── index.js                      # Barrel exporter
│   ├── common_locators.js            # Shared UI components (alerts, dialogs, buttons)
│   ├── login_locators.js             # Login flow locators
│   ├── dashboard_locators.js         # Dashboard container & post-login indicator locators
│   ├── sidebar_locators.js           # Navigation menu locators
│   ├── roles_locators.js             # Roles table & pagination locators
│   └── permissions_locators.js       # Permissions modal & checkbox locators
│
├── config/
│   ├── index.js
│   └── settings.js                   # Configuration loader and path resolver
│
├── pages/
│   ├── index.js                      # Page Object exports
│   ├── base_page.js                  # Base page with explicit waits, safe click & screenshots
│   ├── login_page.js                 # Two-step login flow handler
│   ├── sidebar_nav.js                # Collapsible sidebar menu navigation
│   ├── roles_page.js                 # Roles table reader & pagination handler
│   └── permissions_modal.js          # Modal extractor, incremental scroller & read-only closer
│
├── reports/
│   ├── index.js
│   ├── excel_reporter.js             # Audit workbook builder (Summary, Master, Tabs, Matrix)
│   ├── report_reader.js              # Parser for existing .xlsx audit reports
│   ├── comparison_engine.js          # Diff computation and multi-day trend calculation
│   └── comparison_reporter.js        # Downloadable Pair Comparison & General Ledger builder
│
├── test/
│   └── test_suite.js                 # Automated unit and integration test suite (17 tests)
│
├── utils/
│   ├── index.js
│   └── logger.js                     # Structured console & file logging (audit.log)
│
├── screenshots/                      # Auto-captured screenshots on failure or error
└── reports/                          # Generated timestamped Excel audit & comparison files
```

---

## 🛠️ Prerequisites & Installation

### 1. Requirements
- Node.js 18.0.0 or higher (Node.js v24+ supported)
- npm 9.0.0 or higher

### 2. Install Dependencies
```bash
npm install
```

### 3. Install Playwright Chromium Browser
```bash
npx playwright install chromium
```

---

## ⚙️ Configuration (.env)

Configuration is managed via the `.env` file in the project root:

```ini
BASE_URL=https://dev.instaworkflows.com/dashboard
USER_EMAIL=admin@stridely.com
USER_PASSWORD=Password@123
HEADLESS=False
DEFAULT_TIMEOUT=30000
SLOW_MO=50
```

---

## 🚀 Running the Audit

Execute the audit to scan all roles, extract permissions, and generate an Excel report:

```bash
npm start
```
or
```bash
node run_audit.js
```

---

## 🔍 Historical Permissions Comparison & General Ledger

When you run audits across multiple days (e.g. Day 1, Day 4, Day 5, ..., Day 24), you can compare data day-over-day and generate general ledgers.

### 1. Interactive Comparison Menu
Run without arguments to launch the interactive picker:
```bash
npm run compare
```
or
```bash
node compare.js
```
The CLI displays all downloaded audit sheets found in `reports/` and prompts you to select:
- **Action [1]**: Compare Two Specific Days (enter Day numbers, e.g. Day 1 vs Day 14).
- **Action [2]**: Generate General Ledger across ALL downloaded sheets.
- **Action [3]**: Run Both.

### 2. Compare Two Latest Audits
```bash
npm run compare:latest
```

### 3. Compare Two Specific Days / Dates via CLI
```bash
node compare.js --day1 20261118 --day2 20261120
```
or by file paths:
```bash
node compare.js --file1 reports/role_permissions_report_20261118_223613.xlsx --file2 reports/role_permissions_report_20261120_143211.xlsx
```

### 4. Generate Multi-Day General Ledger Across ALL Sheets
```bash
npm run ledger
```
or
```bash
node compare.js --ledger
```

### 5. Run Both Latest Comparison and Full Ledger
```bash
npm run compare:all
```

---

## 📊 Comparison Reports & Workbooks

### A. Downloadable Pair Comparison Workbook (`comparison_report_<dayA>_vs_<dayB>_<timestamp>.xlsx`)
1. **`Comparison Summary`**:
   - Compares Day 1 vs Day 2 for each role:
     - Perms Count & Delta (`+` / `-` / `0`)
     - Rights Count & Delta (`+` / `-` / `0`)
     - Added Perms count, Removed Perms count, Modified Perms count, Unchanged Perms count
     - Day 1 Status vs Day 2 Status
     - Audit Verdict (`RESOLVED_PASS`, `REGRESSED_FAIL`, `RIGHTS_EXPANDED`, `RIGHTS_RESTRICTED`, `IDENTICAL`)
     - New High-Risk Delete rights, New Inconsistent permissions, New No Rights
2. **`Detailed Changes`**:
   - Pinpoints every specific permission modified, added, or removed.
   - Shows prior rights vs new rights and description (e.g. `Granted: Update, Delete`).
   - Flags risk changes (`NEW HIGH-RISK (Delete Granted)`, `High-Risk Revoked`, etc.).
3. **`All Permissions Diff`**:
   - Master list comparing all permissions across all roles between both dates.

### B. Downloadable General Ledger Workbook (`general_permission_comparison_ledger_<timestamp>.xlsx`)
1. **`Ledger Overview`**:
   - Chronological table of all audit dates, total roles, total permissions, total rights, and pass/fail counts.
2. **`Role Rights Trend`**:
   - Matrix showing every role across every audit date (`Day 1`, `Day 2`, ..., `Day N`), baseline rights, latest rights, overall rights delta, and trend (`STABLE`, `INCREASED`, `DECREASED`).
3. **`Master Permissions Ledger`**:
   - The master ledger tracking every permission and path across all audit dates with shorthand rights (`V, C, U, D` or `-`) and trend analysis (`STABLE`, `EXPANDED`, `RESTRICTED`, `NEWLY_ADDED`, `REVOKED`, `MODIFIED`).
4. **`Anomaly History Ledger`**:
   - Historical log of all High-Risk Delete permissions, No Rights permissions, and Inconsistent access permissions across all audit dates.

---

## 🧪 Automated Test Suite

Run the comprehensive test suite (17 tests covering Settings, Logger, Centralized Locators, BasePage, LoginPage, SidebarNav, RolesPage, PermissionsModal, ExcelReporter, ReportReader, ComparisonEngine, ComparisonReporter, and compare.js runner):

```bash
npm test
```
or
```bash
node test/test_suite.js
```
