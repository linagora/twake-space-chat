import { buildSsoLoginUrl, readLoginToken } from '@/adapters/matrix/matrixLogin'

/** The id Synapse gives the identity provider of `homeserver.yaml`. */
export const SSO_IDP_ID = 'oidc-twake'

const CALLBACK_URL = 'http://127.0.0.1:3000/callback'
const MAX_REDIRECTS = 15

/**
 * Plays the part of the browser for the test stack: follows the redirects
 * from Synapse to Dex, fills the login form of Dex, and returns the
 * `loginToken` Synapse puts in the callback URL.
 */
export async function signInThroughSso(
  homeserverUrl: string,
  email: string,
  password: string
): Promise<string> {
  const cookies = new Map<string, string>()
  let url = buildSsoLoginUrl(homeserverUrl, CALLBACK_URL, SSO_IDP_ID)
  let method = 'GET'
  let body: string | undefined

  for (let step = 0; step < MAX_REDIRECTS; step += 1) {
    const response = await fetch(url, {
      method,
      body,
      redirect: 'manual',
      headers: {
        cookie: [...cookies]
          .map(([key, value]) => `${key}=${value}`)
          .join('; '),
        ...(body && { 'content-type': 'application/x-www-form-urlencoded' })
      }
    })
    for (const cookie of response.headers.getSetCookie()) {
      const [pair = ''] = cookie.split(';')
      const [key = '', ...value] = pair.split('=')
      cookies.set(key, value.join('='))
    }

    const location = response.headers.get('location')
    if (location?.startsWith(CALLBACK_URL)) {
      const loginToken = readLoginToken(new URL(location))
      if (loginToken) return loginToken
      throw new Error(`No loginToken in ${location}`)
    }
    if (location) {
      url = new URL(location, url).href
      method = 'GET'
      body = undefined
      continue
    }

    // The login form of Dex
    const html = await response.text()
    const action = /action="([^"]*)"/.exec(html)?.[1]
    if (!html.includes('name="login"') || !action) {
      throw new Error(`Unexpected page at ${url}: ${html.slice(0, 200)}`)
    }
    url = new URL(action.replaceAll('&amp;', '&'), url).href
    method = 'POST'
    body = new URLSearchParams({ login: email, password }).toString()
  }
  throw new Error('Too many redirects during the SSO sign-in')
}
