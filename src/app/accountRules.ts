import { sameHomeserver } from '@/adapters/matrix/discoverHomeserver'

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

export function ownsWorkplaceBy(
  names: readonly string[],
  localpart: string,
  count: { before: number; anywhere: number }
): boolean {
  if (names.length > 0) return names.includes(localpart) || count.anywhere === 0
  return count.before === 0
}
