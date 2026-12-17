import { ConnectionError, HTTPError, MatrixError } from 'matrix-js-sdk'
import { type Logger } from 'matrix-js-sdk/lib/logger'

import { type DiagnosticCause } from '@/application/ports/Diagnostics'

let onError: (message: string, cause?: DiagnosticCause) => void = () =>
  undefined

export function setSdkErrorSink(
  sink: (message: string, cause?: DiagnosticCause) => void
): void {
  onError = sink
}

let onWarn: (message: string) => void = () => undefined

export function setSdkWarnSink(sink: (message: string) => void): void {
  onWarn = sink
}

export const isMatrixErrcode = (value: unknown): value is string =>
  typeof value === 'string' && /^[A-Z][A-Z0-9_.]{0,63}$/.test(value)

export const errorName = (value: unknown): string | undefined =>
  value instanceof Error ||
  (typeof DOMException !== 'undefined' && value instanceof DOMException)
    ? value.name
    : undefined

const isKeysStoreClosed = (value: unknown): boolean =>
  value instanceof Error &&
  value.message.includes('database connection is closing')

function findLocalCause(args: unknown[]): DiagnosticCause | undefined {
  if (args.some(a => a instanceof ConnectionError))
    return { errorClass: 'ConnectionError' }
  if (args.some(isKeysStoreClosed)) return { errorClass: 'KeysStoreClosed' }
  const name = args.map(errorName).find(n => n !== undefined)
  return name && /^[A-Za-z][A-Za-z0-9]{0,39}$/.test(name)
    ? { errorClass: name }
    : undefined
}

const SEND_PATH =
  /^[^?#]*\/_matrix\/client\/[^?#]*\/rooms\/[^/?#]+\/(?:send\/([^/?#]*)|(redact)\/[^/?#]+)\/[^/?#]+(?:[?#]|$)/

function readEventType(url = ''): string | undefined {
  const [, type, redact] = SEND_PATH.exec(url) ?? []
  if (type === undefined) return redact
  const decoded = type.replace(/%([0-7][\da-f])/gi, (_, hex: string) =>
    String.fromCharCode(Number.parseInt(hex, 16))
  )
  return /^[A-Za-z][\w.-]{0,127}$/.test(decoded) ? decoded : undefined
}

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

function reportToSink(message: string, args: unknown[]): void {
  const cause = findCause(args)
  if (cause) onError(message.slice(0, 200), cause)
  else onError(message.slice(0, 200))
}

const SYNC_ABORTED = 'Sync startup aborted with an error:'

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
    if (
      typeof msg[0] === 'string' &&
      !msg[0].startsWith('Got room state event for unknown room')
    ) {
      reportToSink(msg[0], msg.slice(1))
    }
  },
  getChild: () => quietLogger
}
