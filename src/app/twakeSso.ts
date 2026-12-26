import { createSdk, type Sdk } from '@linagora/twake-sdk'

import { driveUrlOf } from '@/adapters/drive/WorkplaceStack'
import {
  createTwakeOidcSession,
  type TwakeOidcSession
} from '@/adapters/oidc/TwakeOidcSession'
import { STORAGE_KEYS } from '@/domain/extensions'

import { type AppConfig } from './config'
import {
  PROMPT_NONE_TIMEOUT_MS,
  signInInFrame,
  signInInPopup
} from './embedSignIn'
import { toLocalPath } from './returnTo'
import { isHosted, isTeamsTab, signInInTeamsWindow } from './teamsTab'

const TWAKE_SSO_CALLBACK_PATH = '/oidc/callback'
let twakeSso: TwakeOidcSession | null = null
export function twakeSsoOf(config: AppConfig): TwakeOidcSession | null {
  if (!config.sso) return null
  twakeSso ??= createTwakeOidcSession(
    {
      ssoUrl: config.sso.url,
      clientId: config.sso.clientId,
      scope: 'openid email profile workplaceFqdn',
      redirectUri: `${window.location.origin}${TWAKE_SSO_CALLBACK_PATH}`,
      postLogoutRedirectUri: window.location.origin,
      apiUrl: window.location.origin
    },
    isTeamsTab() ? signInInTeamsWindow : signInInPopup,
    authorize => signInInFrame(authorize, PROMPT_NONE_TIMEOUT_MS),
    isHosted()
  )
  return twakeSso
}

const TWAKE_SSO_TRIED_KEY = STORAGE_KEYS.twakeSsoTried

let silentSignIn: Promise<unknown> = Promise.resolve()
export function twakeSsoAsked(): Promise<unknown> {
  return silentSignIn
}

export function signInTwakeSso(config: AppConfig): () => Promise<boolean> {
  const sso = twakeSsoOf(config)
  if (
    !sso ||
    !config.twakeDriveUrl ||
    isHosted() ||
    sso.isAuthenticated() ||
    sessionStorage.getItem(TWAKE_SSO_TRIED_KEY) !== null
  ) {
    return () => Promise.resolve(false)
  }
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
      return false
    }
  }
}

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
