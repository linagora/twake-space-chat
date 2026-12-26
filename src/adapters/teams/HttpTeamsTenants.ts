import { REQUEST_TIMEOUT_MS } from '@/adapters/http'
import { expected } from '@/domain/expected'
import { isRecord, readText } from '@/domain/json'
import { isServiceUrl } from '@/domain/serviceUrl'

export interface TenantHomeserver {
  homeserverUrl: string
  signInCode: string | null
}

function askHomeserver(
  serviceUrl: string,
  proof: { teams_token: string } | { sign_in_code: string }
): Promise<Response> {
  return fetch(`${serviceUrl}/homeserver`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(proof),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
  })
}

async function isTenantUnknown(response: Response): Promise<boolean> {
  if (response.status !== 404) return false
  const body: unknown = await response
    .json()
    .catch(expected('a service without this route answers 404 too', null))
  return isRecord(body) && body.error === 'tenant_not_served'
}

async function readHomeserver(response: Response): Promise<TenantHomeserver> {
  if (response.status !== 200) {
    throw new Error(`teams_homeserver_${String(response.status)}`)
  }
  const body: unknown = await response.json()
  const url = isRecord(body) ? readText(body, 'base_url') : null
  if (!isRecord(body) || !url || !isServiceUrl(url)) {
    throw new Error('teams_homeserver_unreadable')
  }
  return {
    homeserverUrl: url.replace(/\/+$/, ''),
    signInCode: readText(body, 'sign_in_code')
  }
}

export async function fetchTenantHomeserver(
  serviceUrl: string,
  teamsToken: string
): Promise<TenantHomeserver | null> {
  const response = await askHomeserver(serviceUrl, { teams_token: teamsToken })
  if (await isTenantUnknown(response)) return null
  return await readHomeserver(response)
}

export async function fetchSignInHomeserver(
  serviceUrl: string,
  signInCode: string
): Promise<string> {
  const response = await askHomeserver(serviceUrl, { sign_in_code: signInCode })
  return (await readHomeserver(response)).homeserverUrl
}
