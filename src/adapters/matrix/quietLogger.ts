import { ConnectionError, HTTPError, MatrixError } from 'matrix-js-sdk'
import { type Logger } from 'matrix-js-sdk/lib/logger'

import { type DiagnosticCause } from '@/application/ports/Diagnostics'

let onError: (message: string, cause?: DiagnosticCause) => void = () =>
  undefined

/**
 * Where the errors of the SDK go besides the console (the shared worker sets
 * it to its diagnostics). Only the first argument, when it is a text, and the
 * errcode, status and class of a MatrixError / HTTPError (and the kind of send
 * of a refused one), or the class alone of any other error, among the rest:
 * the rest carries ids and data.
 */
export function setSdkErrorSink(
  sink: (message: string, cause?: DiagnosticCause) => void
): void {
  onError = sink
}

let onWarn: (message: string) => void = () => undefined

/**
 * Where the warnings of the SDK go besides the console (the shared worker
 * sets it to a breadcrumb of its diagnostics): the first argument alone, when
 * it is a text, cut to 200 characters. The rest carries ids and data.
 */
export function setSdkWarnSink(sink: (message: string) => void): void {
  onWarn = sink
}

/** The errcode is written by the server: only the shape of a Matrix code is kept. */
export const isMatrixErrcode = (value: unknown): value is string =>
  typeof value === 'string' && /^[A-Z][A-Z0-9_.]{0,63}$/.test(value)

/** The name of an Error or a DOMException (which is no Error in every realm). */
export const errorName = (value: unknown): string | undefined =>
  value instanceof Error ||
  (typeof DOMException !== 'undefined' && value instanceof DOMException)
    ? value.name
    : undefined

/**
 * The browser closed the IndexedDB under the client: the Rust crypto turns
 * the DOMException into a plain Error, so only the static part of its message
 * says it (measured on Chrome 156). The message itself never leaves.
 */
const isKeysStoreClosed = (value: unknown): boolean =>
  value instanceof Error &&
  value.message.includes('database connection is closing')

/** The cause of what is no answer of the server. */
function findLocalCause(args: unknown[]): DiagnosticCause | undefined {
  if (args.some(a => a instanceof ConnectionError))
    return { errorClass: 'ConnectionError' }
  if (args.some(isKeysStoreClosed)) return { errorClass: 'KeysStoreClosed' }
  // A plain error: its class name when it has the shape of one, never its message.
  const name = args.map(errorName).find(n => n !== undefined)
  return name && /^[A-Za-z][A-Za-z0-9]{0,39}$/.test(name)
    ? { errorClass: name }
    : undefined
}

// The path of a send or of a redaction: `[^?#]` keeps the query out of it.
const SEND_PATH =
  /^[^?#]*\/_matrix\/client\/[^?#]*\/rooms\/[^/?#]+\/(?:send\/([^/?#]*)|(redact)\/[^/?#]+)\/[^/?#]+(?:[?#]|$)/

/**
 * Which send the URL of a refused request was: its event type, or `redact`.
 * Nothing else of the URL leaves, it carries ids. The type is written by
 * whoever sends, so only its shape is kept: an id starts with a sigil.
 */
function readEventType(url = ''): string | undefined {
  const [, type, redact] = SEND_PATH.exec(url) ?? []
  if (type === undefined) return redact
  // ASCII escapes only, which `decodeURIComponent` is not needed for and which
  // never throws: any other leaves a « % », refused by the shape.
  const decoded = type.replace(/%([0-7][\da-f])/gi, (_, hex: string) =>
    String.fromCharCode(Number.parseInt(hex, 16))
  )
  return /^[A-Za-z][\w.-]{0,127}$/.test(decoded) ? decoded : undefined
}

// instanceof, never a name: the build minifies class names. The errcode is
// written by the server, so only its shape is kept.
function findCause(args: unknown[]): DiagnosticCause | undefined {
  const error = args.find(a => a instanceof HTTPError)
  if (!(error instanceof HTTPError)) return findLocalCause(args)
  const isMatrix = error instanceof MatrixError
  const errcode = isMatrix ? error.errcode : undefined
  const eventType = isMatrix ? readEventType(error.url) : undefined
  return {
    ...(isMatrixErrcode(errcode) && { errcode }),
    ...(error.httpStatus !== undefined && { httpStatus: error.httpStatus }),
    errorClass: isMatrix ? 'MatrixError' : 'HTTPError',
    ...(eventType && { eventType })
  }
}

/** Reports a message of the SDK, the safe facts of its other arguments with it. */
function reportToSink(message: string, args: unknown[]): void {
  const cause = findCause(args)
  if (cause) onError(message.slice(0, 200), cause)
  else onError(message.slice(0, 200))
}

/**
 * The SDK logs the end of its sync loop at the info level (client.js,
 * `startClient`): the sync is over for good, an error to report.
 */
const SYNC_ABORTED = 'Sync startup aborted with an error:'

/**
 * A logger of the SDK that keeps warnings and errors only: the default one
 * writes everything, ids and message data included, at the debug level. One
 * info message goes to the sink as an error: the end of the sync.
 */
export const quietLogger: Logger = {
  trace: () => undefined,
  debug: () => undefined,
  info: (...msg: unknown[]) => {
    if (msg[0] === SYNC_ABORTED) reportToSink(SYNC_ABORTED, msg.slice(1))
  },
  warn: (...msg: unknown[]) => {
    console.warn(...msg)
    if (typeof msg[0] === 'string') onWarn(msg[0].slice(0, 200))
  },
  error: (...msg: unknown[]) => {
    console.error(...msg)
    // matrix-js-sdk MatrixRTCSessionManager.onRoomState logs this before
    // sliding sync has stored the room: harmless, so not worth a report.
    if (
      typeof msg[0] === 'string' &&
      !msg[0].startsWith('Got room state event for unknown room')
    ) {
      reportToSink(msg[0], msg.slice(1))
    }
  },
  getChild: () => quietLogger
}
