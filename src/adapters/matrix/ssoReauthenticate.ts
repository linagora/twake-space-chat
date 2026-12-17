import { MatrixError } from 'matrix-js-sdk'
import { type UIAuthCallback } from 'matrix-js-sdk/lib/interactive-auth'

export type OpenSsoFallback = (url: string) => Promise<void>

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
  const stage = stages.includes('m.login.sso')
    ? 'm.login.sso'
    : stages.find(candidate => candidate !== 'm.login.password')
  return session && typeof stage === 'string' ? { session, stage } : null
}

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
