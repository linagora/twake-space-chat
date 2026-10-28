import { MatrixError } from 'matrix-js-sdk'
import { type UIAuthCallback } from 'matrix-js-sdk/lib/interactive-auth'

/**
 * Shows the SSO fallback page of the homeserver to the user; resolves once
 * they signed in again there, rejects if they gave up.
 */
export type OpenSsoFallback = (url: string) => Promise<void>

/**
 * The UIA session of a 401 and the stage to show on the fallback page: the
 * SSO when a flow offers it, else the first other stage but the password.
 */
export function readFallbackAuth(
  error: unknown
): { session: string; stage: string } | null {
  if (!(error instanceof MatrixError) || error.httpStatus !== 401) return null
  const { session, flows } = error.data as {
    session?: unknown
    flows?: unknown
  }
  if (typeof session !== 'string' || !Array.isArray(flows)) return null
  const stages = flows.flatMap((flow: { stages?: unknown }) =>
    Array.isArray(flow.stages) ? (flow.stages as unknown[]) : []
  )
  // ponytail: Synapse serves no fallback page for the password: that stage
  // fails as before, until the app asks for the password itself
  const stage = stages.includes('m.login.sso')
    ? 'm.login.sso'
    : stages.find(candidate => candidate !== 'm.login.password')
  return session && typeof stage === 'string' ? { session, stage } : null
}

/**
 * User-interactive auth through the fallback page of the homeserver (spec:
 * fallback auth; the SSO page when offered, any other first stage else):
 * the request is tried as is (a first cross-signing upload needs no proof,
 * MSC3967); when the server asks, the user proves who they are on the
 * fallback page, then the request is replayed with the UIA session.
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
      const auth = readFallbackAuth(error)
      if (!auth) throw error
      const { session, stage } = auth
      await openSsoFallback(
        `${homeserverUrl}/_matrix/client/v3/auth/${stage}/fallback/web?session=${encodeURIComponent(session)}`
      )
      await makeRequest({ session })
    }
  }
}
