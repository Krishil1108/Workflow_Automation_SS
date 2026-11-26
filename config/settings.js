import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const BASE_DIR = path.resolve(__dirname, '..');

export const ENV_PATH = path.join(BASE_DIR, '.env');
dotenv.config({ path: ENV_PATH });

export const BASE_URL = (process.env.BASE_URL || 'https://dev.instaworkflows.com/dashboard').trim();
export const USER_EMAIL = (process.env.USER_EMAIL || '').trim();
export const USER_PASSWORD = (process.env.USER_PASSWORD || '').trim();

export const HEADLESS = ['true', '1', 'yes'].includes((process.env.HEADLESS || 'false').trim().toLowerCase());
export const DEFAULT_TIMEOUT = parseInt(process.env.DEFAULT_TIMEOUT || '30000', 10);
export const SLOW_MO = parseInt(process.env.SLOW_MO || '0', 10);

export const SCREENSHOTS_DIR = path.join(BASE_DIR, 'screenshots');
export const REPORTS_DIR = path.join(BASE_DIR, 'reports');

if (!fs.existsSync(SCREENSHOTS_DIR)) {
  fs.mkdirSync(SCREENSHOTS_DIR, { recursive: true });
}
if (!fs.existsSync(REPORTS_DIR)) {
  fs.mkdirSync(REPORTS_DIR, { recursive: true });
}

export function getReportFilepath() {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const YYYY = now.getFullYear();
  const MM = pad(now.getMonth() + 1);
  const DD = pad(now.getDate());
  const hh = pad(now.getHours());
  const mm = pad(now.getMinutes());
  const ss = pad(now.getSeconds());
  const timestamp = `${YYYY}${MM}${DD}_${hh}${mm}${ss}`;
  const filename = `role_permissions_report_${timestamp}.xlsx`;
  return path.join(REPORTS_DIR, filename);
}

export const get_report_filepath = getReportFilepath;

export function validateConfig() {
  const missing = [];
  if (!BASE_URL) missing.push('BASE_URL');
  if (!USER_EMAIL) missing.push('USER_EMAIL');
  if (!USER_PASSWORD) missing.push('USER_PASSWORD');
  if (missing.length > 0) {
    throw new Error(
      `Missing required configuration values in .env: ${missing.join(', ')}. ` +
      `Please update ${ENV_PATH} before running.`
    );
  }
}

export const validate_config = validateConfig;

export default {
  BASE_DIR,
  ENV_PATH,
  BASE_URL,
  USER_EMAIL,
  USER_PASSWORD,
  HEADLESS,
  DEFAULT_TIMEOUT,
  SLOW_MO,
  SCREENSHOTS_DIR,
  REPORTS_DIR,
  getReportFilepath,
  get_report_filepath,
  validateConfig,
  validate_config,
};
