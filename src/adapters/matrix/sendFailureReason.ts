import { ConnectionError, HTTPError, MatrixError } from 'matrix-js-sdk'

import { errorName } from './quietLogger'

/** M_TOO_LARGE of Synapse, or a bare 413 from a proxy before it (no errcode). */
function isTooLarge(error: unknown): boolean {
  return (
    (error instanceof MatrixError && error.errcode === 'M_TOO_LARGE') ||
    (error instanceof HTTPError && error.httpStatus === 413)
  )
}

/**
 * Why a send threw (instanceof, never a class name: the build minifies them).
 * A `ConnectionError`, or the SDK's own `AbortError` timeout, says the server
 * was not reached; an `HTTPError` is an answer of the server, `request_failed`
 * unless too large; any other error never left the browser: `local_failure`.
 */
export function sendFailureReason(
  error: unknown
): 'too_large' | 'connection_failed' | 'local_failure' | 'request_failed' {
  if (isTooLarge(error)) return 'too_large'
  if (error instanceof HTTPError) return 'request_failed'
  // ponytail: AbortError is matched by name, it is a platform name the build keeps
  return error instanceof ConnectionError || errorName(error) === 'AbortError'
    ? 'connection_failed'
    : 'local_failure'
}
