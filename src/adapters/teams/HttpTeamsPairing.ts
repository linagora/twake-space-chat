import { REQUEST_TIMEOUT_MS } from '@/adapters/http'
import { type TeamsPairing } from '@/application/ports/TeamsPairing'
import { isRecord, readText } from '@/domain/json'
import { type TeamsPusher } from '@/domain/teamsPusher'

export interface PairingTokens {
  fetchTeamsToken: () => Promise<string>
  fetchOpenIdToken: () => Promise<string>
}

function readPusher(body: unknown): TeamsPusher | null {
  if (!isRecord(body) || !isRecord(body.data)) return null
  const appId = readText(body, 'app_id')
  const pushkey = readText(body, 'pushkey')
  const url = readText(body.data, 'url')
  return appId && pushkey && url ? { appId, pushkey, data: { url } } : null
}

// keepalive: the page may leave as soon as the account is signed out
export async function endTeamsPairing(
  serviceUrl: string,
  pushkey: string
): Promise<void> {
  const { ok, status } = await fetch(`${serviceUrl}/pairings`, {
    method: 'DELETE',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ pushkey }),
    keepalive: true
  })
  if (!ok) throw new Error(`teams_unpairing_${String(status)}`)
}

export class HttpTeamsPairing implements TeamsPairing {
  readonly #serviceUrl: string
  readonly #tokens: PairingTokens

  constructor(serviceUrl: string, tokens: PairingTokens) {
    this.#serviceUrl = serviceUrl
    this.#tokens = tokens
  }

  async pair(): Promise<TeamsPusher> {
    const response = await fetch(`${this.#serviceUrl}/pairings`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        teams_token: await this.#tokens.fetchTeamsToken(),
        openid_token: await this.#tokens.fetchOpenIdToken()
      }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
    })
    if (response.status !== 201) {
      throw new Error(`teams_pairing_${String(response.status)}`)
    }
    const pusher = readPusher(await response.json())
    if (!pusher) throw new Error('teams_pairing_unreadable')
    return pusher
  }
}
