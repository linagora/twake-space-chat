import { useQueries } from '@tanstack/react-query'

import { type ReadyAccount, useSession } from '@/app/session'
import {
  computeTotalUnread,
  isUnread,
  type UnreadCount
} from '@/domain/readState'

import { roomListQuery } from './queries'

export function useAccounts(): {
  accounts: readonly ReadyAccount[]
  activeUserId: string | null
} {
  const { state } = useSession()
  return state.status === 'ready'
    ? { accounts: state.accounts, activeUserId: state.activeUserId }
    : { accounts: [], activeUserId: null }
}

export interface AccountUnread {
  unreadCount: number
  mentionCount: number
  hasUnread: boolean
}

export function useAccountsUnread(): ReadonlyMap<string, AccountUnread> {
  const { accounts } = useAccounts()
  const lists = useQueries({
    queries: accounts.map(account =>
      roomListQuery(account.app, account.accountKey)
    )
  })
  return new Map(
    accounts.map((account, index) => {
      const entries = account.isSupervised ? [] : (lists[index]?.data ?? [])
      const total = computeTotalUnread(entries.map(entry => entry.unread))
      return [
        account.userId,
        {
          unreadCount: total.unreadCount,
          mentionCount: total.mentionCount,
          hasUnread: entries.some(entry => isUnread(entry.unread))
        }
      ]
    })
  )
}

export function addOtherAccounts(
  total: UnreadCount,
  accountsUnread: ReadonlyMap<string, AccountUnread>,
  userId: string
): UnreadCount {
  const sum = { ...total }
  for (const [other, waiting] of accountsUnread) {
    if (other !== userId) {
      sum.unreadCount += waiting.unreadCount
      sum.mentionCount += waiting.mentionCount
    }
  }
  return sum
}

export function accountErrorKey(error: unknown): string {
  const fields =
    typeof error === 'object' && error !== null
      ? (error as Record<string, unknown>)
      : {}
  if (fields.httpStatus === 429) return 'accounts.errors.rate_limited'
  const known = [
    'homeserver_not_found',
    'homeserver_invalid',
    'insecure_homeserver',
    'homeserver_blocked',
    'no_supported_login',
    'account_already_added',
    'account_mismatch',
    'sign_in_hijacked',
    'too_many_accounts',
    'popup_blocked',
    'M_FORBIDDEN',
    'M_USER_DEACTIVATED'
  ]
  const code =
    typeof fields.errcode === 'string'
      ? fields.errcode
      : error instanceof Error
        ? error.message
        : ''
  return known.includes(code)
    ? `accounts.errors.${code}`
    : 'accounts.errors.generic'
}
