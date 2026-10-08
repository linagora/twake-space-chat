import { REQUEST_TIMEOUT_MS } from '@/adapters/http'

/**
 * A request to the ToM server: JSON, the access token of the user as the
 * authorization, and a time limit.
 */
export function tomRequest(
  baseUrl: string,
  getAuthorizationHeader: () => string,
  path: string,
  {
    method = 'GET',
    body,
    timeoutMs = REQUEST_TIMEOUT_MS
  }: {
    method?: 'GET' | 'POST' | 'PUT' | 'DELETE'
    body?: unknown
    timeoutMs?: number
  } = {}
): Promise<Response> {
  return fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      'content-type': 'application/json',
      authorization: getAuthorizationHeader()
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs)
  })
}
