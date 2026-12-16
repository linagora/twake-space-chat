import { REQUEST_TIMEOUT_MS } from '@/adapters/http'
import { type OpenIdToken } from '@/application/ports/OpenId'
import { type RemotePeople } from '@/application/ports/RemotePeople'
import { type Contact } from '@/domain/contact'
import { ignoreExpected } from '@/domain/expected'

import { discoverTwakeServices } from './discoverTwakeServices'
import { parseContact } from './tomContacts'
import { tomRequest } from './tomRequest'

/**
 * The card of a person of another server, from the ToM of their server: it
 * alone knows their e-mail and the visibility they chose. The client signs in
 * there with a token of the identity service got from a Matrix OpenID token
 * (Identity Service API v2, `/account/register`), never its access token
 * (DECISION.md D953). The token is kept per server.
 */
export class RemoteTomPeople implements RemotePeople {
  readonly #getOpenIdToken: () => Promise<OpenIdToken>
  readonly #tokens = new Map<string, string>()

  constructor(getOpenIdToken: () => Promise<OpenIdToken>) {
    this.#getOpenIdToken = getOpenIdToken
  }

  async fetchContact(userId: string): Promise<Contact | null> {
    try {
      const { tomServerUrl } = await discoverTwakeServices(
        `https://${userId.slice(userId.indexOf(':') + 1)}`,
        userId
      )
      if (!tomServerUrl) return null
      let response = await this.#ask(tomServerUrl, userId)
      if (response.status === 401) {
        this.#tokens.delete(tomServerUrl)
        response = await this.#ask(tomServerUrl, userId)
      }
      return response.ok ? parseContact(await response.json()) : null
    } catch (error) {
      ignoreExpected(error, 'their server may run no ToM or refuse us: no card')
      return null
    }
  }

  async #ask(tom: string, userId: string): Promise<Response> {
    const token = await this.#tokenFor(tom)
    return tomRequest(
      tom,
      () => `Bearer ${token}`,
      `/_twake/v1/user_info/${encodeURIComponent(userId)}`
    )
  }

  async #tokenFor(tom: string): Promise<string> {
    const known = this.#tokens.get(tom)
    if (known) return known
    const response = await fetch(
      `${tom}/_matrix/identity/v2/account/register`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(await this.#getOpenIdToken()),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
      }
    )
    if (!response.ok) throw new Error('register refused')
    const { token } = (await response.json()) as { token?: unknown }
    if (typeof token !== 'string') throw new Error('no identity token')
    this.#tokens.set(tom, token)
    return token
  }
}
