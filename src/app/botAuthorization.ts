import { type TwakeOidcSession } from '@/adapters/oidc/TwakeOidcSession'
import { expected } from '@/domain/expected'

export function botAuthorization(
  sso: Pick<TwakeOidcSession, 'getAuthorizationHeader' | 'startLoginSilently'>
): () => Promise<string | null> {
  let frame: Promise<void> | undefined
  return async () => {
    const own = await sso.getAuthorizationHeader()
    if (own) return own
    frame ??= sso
      .startLoginSilently()
      .catch(
        expected('no session of the identity provider: the token stays empty')
      )
    await frame
    return sso.getAuthorizationHeader()
  }
}
