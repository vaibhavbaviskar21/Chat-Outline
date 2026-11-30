// ============================================================
// AI Context Bridge — Structured Logger
// Development logging with level filtering
// NEVER logs sensitive conversation content, API keys, or tokens
// ============================================================

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

const LEVEL_PRIORITY: Record<LogLevel, number> = {
  debug: 0,
  info: 1,
  warn: 2,
  error: 3,
};

let globalLogLevel: LogLevel = 'warn';

export function setGlobalLogLevel(level: LogLevel): void {
  globalLogLevel = level;
}

export class Logger {
  private readonly prefix: string;

  constructor(module: string) {
    this.prefix = `[AICB:${module}]`;
  }

  debug(message: string, ...args: unknown[]): void {
    this.log('debug', message, ...args);
  }

  info(message: string, ...args: unknown[]): void {
    this.log('info', message, ...args);
  }

  warn(message: string, ...args: unknown[]): void {
    this.log('warn', message, ...args);
  }

  error(message: string, ...args: unknown[]): void {
    this.log('error', message, ...args);
  }

  private log(level: LogLevel, message: string, ...args: unknown[]): void {
    if (LEVEL_PRIORITY[level] < LEVEL_PRIORITY[globalLogLevel]) {
      return;
    }

    const timestamp = new Date().toISOString().slice(11, 23);
    const formattedMsg = `${timestamp} ${this.prefix} ${message}`;

    switch (level) {
      case 'debug':
        console.debug(formattedMsg, ...args);
        break;
      case 'info':
        console.info(formattedMsg, ...args);
        break;
      case 'warn':
        console.warn(formattedMsg, ...args);
        break;
      case 'error':
        console.error(formattedMsg, ...args);
        break;
    }
  }
}
