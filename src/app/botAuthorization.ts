import { type TwakeOidcSession } from '@/adapters/oidc/TwakeOidcSession'
import { expected } from '@/domain/expected'

/**
 * The `Authorization` header of the Twake SSO for the bot accounts (D946).
 * A deployment without TWAKE_DRIVE_URL never signs in at load, so the bots
 * ask for it themselves: the token in memory, else one try of the hidden
 * frame (shared by calls made together, never repeated), else null, which the
 * page answers with « Sign in ». A sign-in by hand is read at the next call.
 *
 * Used by: wireChatApp (`botAccounts`).
 */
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
