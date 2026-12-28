export type LogLevel = 'info' | 'warn' | 'error';
export type LogFields = Record<string, unknown>;

/**
 * `message` is always the same words for the same problem, and `fields` the details: our alerts
 * count by message. Never put an invoice, an email or a password in either.
 */
export interface Logger {
  info(message: string, fields?: LogFields): void;
  warn(message: string, fields?: LogFields): void;
  error(message: string, fields?: LogFields): void;
}

export type LogSink = (level: LogLevel, message: string, fields: LogFields) => void;

/** One JSON line per event, as Cloudflare's dashboard and `wrangler tail` show it. */
export const consoleSink: LogSink = (level, message, fields) => {
  const write = level === 'info' ? console.log : console[level];
  write(JSON.stringify({ level, message, ...fields }));
};

export function createLogger(...sinks: LogSink[]): Logger {
  const write = (level: LogLevel) => (message: string, fields: LogFields = {}) => {
    for (const sink of sinks) sink(level, message, fields);
  };
  return { info: write('info'), warn: write('warn'), error: write('error') };
}
