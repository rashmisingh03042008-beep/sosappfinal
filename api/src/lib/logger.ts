export type LogLevel = 'INFO' | 'WARN' | 'ERROR';

export interface LogContext {
  requestId?: string;
  userId?: string;
  sessionId?: string;
  action?: string;
  [key: string]: unknown;
}

function writeLog(level: LogLevel, message: string, context: LogContext = {}): void {
  const entry = {
    timestamp: new Date().toISOString(),
    level,
    service: 'kavach-api',
    message,
    ...context,
  };
  const serialized = JSON.stringify(entry);
  if (level === 'ERROR') {
    console.error(serialized);
  } else if (level === 'WARN') {
    console.warn(serialized);
  } else {
    console.log(serialized);
  }
}

export const logger = {
  info: (message: string, context?: LogContext) => writeLog('INFO', message, context),
  warn: (message: string, context?: LogContext) => writeLog('WARN', message, context),
  error: (message: string, context?: LogContext) => writeLog('ERROR', message, context),
};
