import { initAsync } from '@matrix-org/matrix-sdk-crypto-wasm'

import { REQUEST_TIMEOUT_MS } from '@/adapters/http'
import { expected } from '@/domain/expected'

import { type MatrixCredentials } from './matrixLogin'

const CLIENT_READS = [
  '/_matrix/client/versions',
  '/_matrix/client/v3/pushrules/'
]

export interface PublishedKeys {
  device_keys?: Record<
    string,
    Record<string, { keys?: Record<string, string> }>
  >
}

interface EarlyAnswers {
  reads: Map<string, Promise<Response | null>>
  ownKeys: Promise<PublishedKeys | null> | null
}

const byToken = new Map<string, EarlyAnswers>()

// Only a good answer is kept: anything else is asked again by the client, so
// a refused token or a failure takes the path it always took.
async function ask(
  credentials: MatrixCredentials,
  path: string,
  body?: object
): Promise<Response | null> {
  const response = await fetch(`${credentials.homeserverUrl}${path}`, {
    headers: {
      Accept: 'application/json',
      Authorization: `Bearer ${credentials.accessToken}`,
      ...(body && { 'Content-Type': 'application/json' })
    },
    ...(body && { method: 'POST', body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
  }).catch(expected('the client asks again and reports it', null))
  return response?.ok ? response : null
}

async function askOwnKeys(
  credentials: MatrixCredentials
): Promise<PublishedKeys | null> {
  const response = await ask(credentials, '/_matrix/client/v3/keys/query', {
    device_keys: { [credentials.userId]: [credentials.deviceId] }
  })
  return response
    ? await (response.json() as Promise<PublishedKeys>).catch(
        expected('asked again after the store is open', null)
      )
    : null
}

export function askEarly(credentials: MatrixCredentials): void {
  initAsync().catch(expected('the start of the crypto fails with this error'))
  import('matrix-js-sdk/lib/rust-crypto/index.js').catch(
    expected('the start of the crypto asks for it again')
  )
  const { accessToken } = credentials
  if (byToken.has(accessToken)) return
  const answers: EarlyAnswers = {
    reads: new Map(
      CLIENT_READS.map(path => [
        `${credentials.homeserverUrl}${path}`,
        ask(credentials, path)
      ])
    ),
    ownKeys: askOwnKeys(credentials)
  }
  byToken.set(accessToken, answers)
  setTimeout(() => {
    byToken.delete(accessToken)
  }, REQUEST_TIMEOUT_MS)
}

export function takeOwnKeys(
  accessToken: string
): Promise<PublishedKeys | null> {
  const answers = byToken.get(accessToken)
  const ownKeys = answers?.ownKeys ?? null
  if (answers) answers.ownKeys = null
  return Promise.resolve(ownKeys)
}

function takeRead(
  accessToken: string,
  input: RequestInfo | URL,
  method = 'GET'
): Promise<Response | null> | null {
  const reads = byToken.get(accessToken)?.reads
  const url = input instanceof Request ? input.url : String(input)
  const read = method === 'GET' ? reads?.get(url) : undefined
  if (!read) return null
  reads?.delete(url)
  return read
}

export function fetchWithEarlyAnswers(accessToken: string): typeof fetch {
  return async (input, init) => {
    const answer = await takeRead(accessToken, input, init?.method)
    init?.signal?.throwIfAborted()
    return answer ?? fetch(input, init)
  }
}
