import { type Logger } from 'matrix-js-sdk/lib/logger'

let onError: (message: string) => void = () => undefined

/**
 * Where the errors of the SDK go besides the console (the shared worker sets
 * it to its diagnostics). Only the first argument, when it is a text: the
 * rest carries ids and data.
 */
export function setSdkErrorSink(sink: (message: string) => void): void {
  onError = sink
}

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
    // matrix-js-sdk MatrixRTCSessionManager.onRoomState logs this before
    // sliding sync has stored the room: harmless, so not worth a report.
    if (
      typeof msg[0] === 'string' &&
      !msg[0].startsWith('Got room state event for unknown room')
    )
      onError(msg[0].slice(0, 200))
  },
  getChild: () => quietLogger
}
