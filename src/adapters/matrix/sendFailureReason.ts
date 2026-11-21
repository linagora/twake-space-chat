import { ConnectionError, HTTPError, MatrixError } from 'matrix-js-sdk'

/** M_TOO_LARGE of Synapse, or a bare 413 from a proxy before it (no errcode). */
function isTooLarge(error: unknown): boolean {
  return (
    (error instanceof MatrixError && error.errcode === 'M_TOO_LARGE') ||
    (error instanceof HTTPError && error.httpStatus === 413)
  )
}

/**
 * Why a send threw. Only a `ConnectionError` says the server was not
 * reached (instanceof, never a class name: the build minifies them); any
 * other error, a refusal included, stays `request_failed`.
 */
export function sendFailureReason(
  error: unknown
): 'too_large' | 'connection_failed' | 'request_failed' {
  if (isTooLarge(error)) return 'too_large'
  return error instanceof ConnectionError
    ? 'connection_failed'
    : 'request_failed'
}
