import { ConnectionError, HTTPError, MatrixError } from 'matrix-js-sdk'

import { errorName } from './quietLogger'

function isTooLarge(error: unknown): boolean {
  return (
    (error instanceof MatrixError && error.errcode === 'M_TOO_LARGE') ||
    (error instanceof HTTPError && error.httpStatus === 413)
  )
}

export function sendFailureReason(
  error: unknown
): 'too_large' | 'connection_failed' | 'local_failure' | 'request_failed' {
  if (isTooLarge(error)) return 'too_large'
  if (error instanceof HTTPError) return 'request_failed'
  return error instanceof ConnectionError || errorName(error) === 'AbortError'
    ? 'connection_failed'
    : 'local_failure'
}
