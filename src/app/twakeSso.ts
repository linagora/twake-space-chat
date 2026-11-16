import { createSdk, type Sdk } from '@linagora/twake-sdk'

import { driveUrlOf } from '@/adapters/drive/WorkplaceStack'
import {
  createTwakeOidcSession,
  type TwakeOidcSession
} from '@/adapters/oidc/TwakeOidcSession'
import { STORAGE_KEYS } from '@/domain/extensions'

import { type AppConfig } from './config'
import {
  isEmbedded,
  PROMPT_NONE_TIMEOUT_MS,
  signInInFrame,
  signInInPopup
} from './embedSignIn'
import { toLocalPath } from './returnTo'

// The Twake SSO, apart from the Matrix one (D4): only Drive asks for it
// (D36), on demand; its tokens live in this page's memory
const TWAKE_SSO_CALLBACK_PATH = '/oidc/callback'
let twakeSso: TwakeOidcSession | null = null
export function twakeSsoOf(config: AppConfig): TwakeOidcSession | null {
  if (!config.sso) return null
  twakeSso ??= createTwakeOidcSession(
    {
      ssoUrl: config.sso.url,
      clientId: config.sso.clientId,
      // `workplaceFqdn` names the platform of the user, for its bar (D64)
      scope: 'openid email profile workplaceFqdn',
      redirectUri: `${window.location.origin}${TWAKE_SSO_CALLBACK_PATH}`,
      postLogoutRedirectUri: window.location.origin,
      apiUrl: window.location.origin
    },
    signInInPopup,
    authorize => signInInFrame(authorize, PROMPT_NONE_TIMEOUT_MS),
    // Inside Twake Space, the frame never leaves for the SSO (D39)
    isEmbedded()
  )
  return twakeSso
}

// Set when this tab left for the Twake SSO: a sign-in that fails never
// sends it there again
const TWAKE_SSO_TRIED_KEY = STORAGE_KEYS.twakeSsoTried

// The hidden frame of this load: an account that starts before it answers
// would read no id token, and keep the local bar for the whole load
let silentSignIn: Promise<unknown> = Promise.resolve()
/** Settles once the hidden frame of the Twake SSO answered, or was not asked. */
export function twakeSsoAsked(): Promise<unknown> {
  return silentSignIn
}

/**
 * The platform bar (D64) needs the id token of the Twake SSO, which lives
 * in memory: once per load, in a hidden frame while the session of the
 * identity provider lasts, else the page goes there (D511). Standalone only:
 * the frame of Twake Space may not leave (D39), and draws no bar. The frame
 * starts at once, beside the Matrix accounts; the function returned waits
 * for it and leaves when it got no session: true when the page left.
 */
export function signInTwakeSso(config: AppConfig): () => Promise<boolean> {
  const sso = twakeSsoOf(config)
  if (
    !sso ||
    !config.twakeDriveUrl ||
    isEmbedded() ||
    sso.isAuthenticated() ||
    sessionStorage.getItem(TWAKE_SSO_TRIED_KEY) !== null
  ) {
    return () => Promise.resolve(false)
  }
  // The page stays: config.json and the rest are not loaded twice (D511).
  // The cap covers the discovery of the SSO too, whose own timeout is 30 s
  let timer: ReturnType<typeof setTimeout> | undefined
  const silent = Promise.race([
    sso.startLoginSilently(),
    new Promise<never>((_resolve, reject) => {
      timer = setTimeout(reject, PROMPT_NONE_TIMEOUT_MS)
    })
  ])
    .then(
      () => true,
      () => false
    )
    .finally(() => {
      clearTimeout(timer)
    })
  silentSignIn = silent
  return async () => {
    if (await silent) return false
    sessionStorage.setItem(TWAKE_SSO_TRIED_KEY, '1')
    try {
      await sso.startLogin()
      return true
    } catch {
      // The SSO is out of reach: the local app bar does
      return false
    }
  }
}

/** The client of the platform of the user, once the Twake SSO named it. */
export function platformOf(config: AppConfig, localpart: string): Sdk | null {
  const sso = twakeSsoOf(config)
  const idToken = sso?.getIdToken()
  const workplaceFqdn = sso?.getWorkplaceFqdn()
  if (!sso || !config.twakeDriveUrl || !idToken || !workplaceFqdn) return null
  return createSdk({
    platformURL: driveUrlOf(config.twakeDriveUrl, {
      email: sso.getEmail() ?? `${localpart}@`,
      workplaceFqdn
    }),
    idToken
  })
}

/** Back from the Twake SSO (Drive, D36): its tokens, then the page it left. */
export async function completeTwakeSso(
  config: AppConfig,
  url: URL
): Promise<void> {
  const sso = twakeSsoOf(config)
  if (url.pathname !== TWAKE_SSO_CALLBACK_PATH || !sso) return
  const signedIn = await sso.completeLogin().catch(() => null)
  if (signedIn) sessionStorage.removeItem(TWAKE_SSO_TRIED_KEY)
  window.history.replaceState(null, '', toLocalPath(signedIn?.returnTo ?? '/'))
}
