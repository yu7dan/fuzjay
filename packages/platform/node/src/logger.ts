import type { LogFields, Logger } from '@fuzjay/contracts'

export type LogLevel = 'debug' | 'info' | 'warn' | 'error'

export interface ConsoleLoggerOptions {
  /** Lowest level that is written; defaults to `info`. */
  readonly level?: LogLevel
  /** Receives one JSON line per entry; defaults to stderr. */
  readonly write?: (line: string) => void
}

interface LoggerSink {
  readonly minRank: number
  readonly write: (line: string) => void
}

const RANK: Readonly<Record<LogLevel, number>> = { debug: 10, info: 20, warn: 30, error: 40 }
const SECRET_FIELD = /key|token|secret|password|signature/i
const REDACTED = '[redacted]'

/**
 * JSON-lines logger for the daemon. Reserved keys (`t`, `level`, `msg`) always win over
 * fields, and any field whose name looks secret is replaced by "[redacted]".
 */
export function createConsoleLogger(options: ConsoleLoggerOptions = {}): Logger {
  const sink: LoggerSink = {
    minRank: RANK[options.level ?? 'info'],
    write: options.write ?? writeLineToStderr,
  }
  return createLogger({}, sink)
}

function createLogger(base: LogFields, sink: LoggerSink): Logger {
  const emit = (level: LogLevel, message: string, fields?: LogFields): void => {
    if (RANK[level] < sink.minRank) return
    const entry = {
      ...redactFields({ ...base, ...fields }),
      t: new Date().toISOString(),
      level,
      msg: message,
    }
    sink.write(JSON.stringify(entry))
  }
  return {
    debug: (message, fields) => {
      emit('debug', message, fields)
    },
    info: (message, fields) => {
      emit('info', message, fields)
    },
    warn: (message, fields) => {
      emit('warn', message, fields)
    },
    error: (message, fields) => {
      emit('error', message, fields)
    },
    child: (fields) => createLogger({ ...base, ...fields }, sink),
  }
}

function redactFields(fields: LogFields): LogFields {
  const redacted: Record<string, string | number | boolean | null> = {}
  for (const [name, value] of Object.entries(fields)) {
    redacted[name] = SECRET_FIELD.test(name) ? REDACTED : value
  }
  return redacted
}

function writeLineToStderr(line: string): void {
  process.stderr.write(`${line}\n`)
}
