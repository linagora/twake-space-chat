import { type Logger } from 'matrix-js-sdk/lib/logger'

/**
 * A logger of the SDK that keeps warnings and errors only: the default one
 * writes everything, ids and message data included, at the debug level.
 */
export const quietLogger: Logger = {
  trace: () => undefined,
  debug: () => undefined,
  info: () => undefined,
  warn: (...msg: unknown[]) => {
    console.warn(...msg)
  },
  error: (...msg: unknown[]) => {
    console.error(...msg)
  },
  getChild: () => quietLogger
}
