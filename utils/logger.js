import fs from 'fs';
import path from 'path';
import { BASE_DIR } from '../config/settings.js';

export const LOG_FILE = path.join(BASE_DIR, 'audit.log');

const LOG_LEVELS = {
  DEBUG: 10,
  INFO: 20,
  WARNING: 30,
  WARN: 30,
  ERROR: 40,
  CRITICAL: 50,
};

function formatTimestamp(forFile = false) {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const YYYY = now.getFullYear();
  const MM = pad(now.getMonth() + 1);
  const DD = pad(now.getDate());
  const hh = pad(now.getHours());
  const mm = pad(now.getMinutes());
  const ss = pad(now.getSeconds());

  if (forFile) {
    return `${YYYY}-${MM}-${DD} ${hh}:${mm}:${ss}`;
  }
  return `${hh}:${mm}:${ss}`;
}

function getCallerInfo() {
  const origPrepareStackTrace = Error.prepareStackTrace;
  try {
    Error.prepareStackTrace = (err, stack) => stack;
    const err = new Error();
    const stack = err.stack;
    Error.prepareStackTrace = origPrepareStackTrace;

    if (Array.isArray(stack)) {
      for (let i = 1; i < stack.length; i++) {
        const fileName = stack[i].getFileName() || '';
        if (!fileName.includes('logger.js') && !fileName.includes('node:')) {
          const basename = path.basename(fileName);
          const lineNo = stack[i].getLineNumber();
          return `(${basename}:${lineNo})`;
        }
      }
    }
  } catch (_) {
    Error.prepareStackTrace = origPrepareStackTrace;
  }
  return '';
}

class Logger {
  constructor(name = 'RoleAudit') {
    this.name = name;
    this.minConsoleLevel = LOG_LEVELS.INFO;
    this.minFileLevel = LOG_LEVELS.DEBUG;
  }

  log(levelName, message, err = null) {
    const level = (levelName || 'INFO').toUpperCase();
    const numericLevel = LOG_LEVELS[level] || LOG_LEVELS.INFO;

    let fullMessage = message;
    if (err) {
      if (err.stack) {
        fullMessage += `\n${err.stack}`;
      } else {
        fullMessage += `\n${err}`;
      }
    }

    const caller = getCallerInfo();
    const fileTime = formatTimestamp(true);
    const consoleTime = formatTimestamp(false);

    if (numericLevel >= this.minFileLevel) {
      const fileLevelPadded = level.padEnd(8);
      const fileLine = `${fileTime} [${fileLevelPadded}] ${caller ? caller + ' ' : ''}${fullMessage}`;
      try {
        fs.appendFileSync(LOG_FILE, fileLine + '\n', 'utf8');
      } catch (writeErr) {
        process.stderr.write(`Failed to write to audit.log: ${writeErr.message}\n`);
      }
    }

    if (numericLevel >= this.minConsoleLevel) {
      const consoleLevelPadded = level.substring(0, 5).padEnd(5);
      const consoleLine = `${consoleTime} [${consoleLevelPadded}] ${fullMessage}`;
      if (numericLevel >= LOG_LEVELS.ERROR) {
        console.error(consoleLine);
      } else {
        console.log(consoleLine);
      }
    }
  }

  debug(msg, err = null) {
    this.log('DEBUG', msg, err);
  }

  info(msg, err = null) {
    this.log('INFO', msg, err);
  }

  warn(msg, err = null) {
    this.log('WARNING', msg, err);
  }

  warning(msg, err = null) {
    this.log('WARNING', msg, err);
  }

  error(msg, err = null) {
    this.log('ERROR', msg, err);
  }

  critical(msg, err = null) {
    this.log('CRITICAL', msg, err);
  }
}

export const logger = new Logger('RoleAudit');
export default logger;
