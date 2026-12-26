import { ignoreExpected } from './expected'
import { isRecord } from './json'

// Read, never verified: a claim may name something here, it proves nothing
export function readJwtClaims(token: string): Record<string, unknown> {
  try {
    const [, payload = ''] = token.split('.')
    const claims: unknown = JSON.parse(
      atob(payload.replace(/-/g, '+').replace(/_/g, '/'))
    )
    return isRecord(claims) ? claims : {}
  } catch (error) {
    ignoreExpected(error, 'not a JWT, read as one without claims')
    return {}
  }
}
