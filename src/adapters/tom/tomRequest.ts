import { REQUEST_TIMEOUT_MS } from '@/adapters/http'

export function tomRequest(
  baseUrl: string,
  getAuthorizationHeader: () => string,
  path: string,
  {
    method = 'GET',
    body,
    timeoutMs = REQUEST_TIMEOUT_MS,
    signal
  }: {
    method?: 'GET' | 'POST' | 'PUT' | 'DELETE'
    body?: unknown
    timeoutMs?: number
    signal?: AbortSignal
  } = {}
): Promise<Response> {
  return fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      'content-type': 'application/json',
      authorization: getAuthorizationHeader()
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: signal
      ? AbortSignal.any([AbortSignal.timeout(timeoutMs), signal])
      : AbortSignal.timeout(timeoutMs)
  })
}
