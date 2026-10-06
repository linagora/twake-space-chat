import { MatrixError } from 'matrix-js-sdk'
import { type UIAuthCallback } from 'matrix-js-sdk/lib/interactive-auth'

/**
 * Shows the SSO fallback page of the homeserver to the user; resolves once
 * they signed in again there, rejects if they gave up.
 */
export type OpenSsoFallback = (url: string) => Promise<void>

/** The UIA session of a 401 that offers the SSO stage, null otherwise. */
export function readSsoSession(error: unknown): string | null {
  if (!(error instanceof MatrixError) || error.httpStatus !== 401) return null
  const { session, flows } = error.data as {
    session?: unknown
    flows?: unknown
  }
  const offersSso =
    Array.isArray(flows) &&
    flows.some(
      (flow: { stages?: unknown }) =>
        Array.isArray(flow.stages) && flow.stages.includes('m.login.sso')
    )
  return typeof session === 'string' && offersSso ? session : null
}

/**
 * User-interactive auth through the SSO of Synapse (spec: fallback auth):
 * the request is tried as is (a first cross-signing upload needs no proof,
 * MSC3967); when the server asks, the user signs in again on the fallback
 * page, then the request is replayed with the UIA session.
 */
export function makeSsoReauthenticate(
  homeserverUrl: string,
  openSsoFallback: OpenSsoFallback
): UIAuthCallback<void> {
  return async makeRequest => {
    try {
      await makeRequest(null)
      return
    } catch (error) {
      const session = readSsoSession(error)
      if (!session) throw error
      await openSsoFallback(
        `${homeserverUrl}/_matrix/client/v3/auth/m.login.sso/fallback/web?session=${encodeURIComponent(session)}`
      )
      await makeRequest({ session })
    }
  }
}
