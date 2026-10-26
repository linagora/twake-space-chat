import { sameHomeserver } from '@/adapters/matrix/discoverHomeserver'

/**
 * In Twake Space, the one account the frame serves (D373): of the configured
 * homeserver, the one on screen last when it is of that server, else the
 * first.
 */
export function pickEmbeddedAccount<
  Account extends { userId: string; homeserverUrl: string }
>(
  accounts: readonly Account[],
  active: string | null,
  homeserverUrl: string
): Account[] {
  const ofServer = accounts.filter(account =>
    sameHomeserver(account.homeserverUrl, homeserverUrl)
  )
  const chosen = ofServer.find(account => account.userId === active)
  return chosen ? [chosen] : ofServer.slice(0, 1)
}

/**
 * Whether an account of the configured homeserver owns the workplace (Drive,
 * Mail, platform bar). `names` are what the Twake SSO calls the user (empty
 * when it is signed out); `before` and `anywhere` count the other accounts
 * of that homeserver, started before it and in the whole browser.
 */
export function ownsWorkplaceBy(
  names: readonly string[],
  localpart: string,
  count: { before: number; anywhere: number }
): boolean {
  // Signed in at the SSO as someone else: not this account, unless it is the
  // only one of the server. The identity provider may name the user by
  // something other than the Matrix localpart, and a single-account user has
  // no one else to mistake it for (as before multi-account)
  if (names.length > 0) return names.includes(localpart) || count.anywhere === 0
  // Signed out at the SSO: the first account has it
  return count.before === 0
}
