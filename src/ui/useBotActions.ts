import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

import { type ChatApp } from '@/app/createChatApp'
import {
  type BotAccount,
  type BotCredentials,
  type BotError,
  type BotOutcome
} from '@/domain/botAccount'

import { useChatApp } from './chatAppContext'
import { chatKeys } from './queries'

/** What the last action of the list says: it worked, or why it did not. */
export type BotNotice = { suspended: string } | { error: BotError }

/** The token of an agent, and the bot it is for. */
export interface IssuedToken {
  bot: BotAccount
  credentials: BotCredentials
}

/** A call that threw (the adapter's chunk failed to load): « Not done ». */
const rejectedAsFailed = <T extends object>(
  call: Promise<BotOutcome<T>>
): Promise<BotOutcome<T>> =>
  call.catch(() => ({ ok: false, error: 'request_failed' }) as const)

/**
 * The actions of Settings › Bots that act on the list itself (D943): giving
 * the agent its token, suspending it, and the answer of each. The token is
 * held in the state of the screen and nowhere else; `forgetToken` drops it.
 * `settle` runs an action of a dialog, then reads the list again.
 *
 * Used by: BotsSetting.
 */
export function useBotActions(bots: NonNullable<ChatApp['bots']>): {
  notice: BotNotice | null
  issued: IssuedToken | null
  isIssuing: boolean
  issue: (bot: BotAccount, options?: { identityReady?: boolean }) => void
  suspend: (bot: BotAccount) => void
  forgetToken: () => void
  settle: <T extends object>(
    call: Promise<BotOutcome<T>>
  ) => Promise<BotOutcome<T>>
} {
  const { accountKey } = useChatApp()
  const queryClient = useQueryClient()
  const [notice, setNotice] = useState<BotNotice | null>(null)
  const [issued, setIssued] = useState<IssuedToken | null>(null)
  const [isIssuing, setIssuing] = useState(false)

  return {
    notice,
    issued,
    isIssuing,
    issue: (bot, options) => {
      void (async () => {
        setNotice(null)
        setIssuing(true)
        const outcome = await rejectedAsFailed(
          bots.issueAgentToken(bot.userId, 'pointer', options)
        )
        setIssuing(false)
        // A new token reactivates a suspended bot: read the list again
        await queryClient.invalidateQueries({
          queryKey: chatKeys.bots(accountKey)
        })
        if (outcome.ok) {
          const { accessToken, deviceId } = outcome
          setIssued({ bot, credentials: { accessToken, deviceId } })
        } else if (outcome.error !== 'suspended') {
          // Suspended is the answer, shown by the list read again above
          setNotice({ error: outcome.error })
        }
      })()
    },
    suspend: bot => {
      void (async () => {
        setNotice(null)
        const outcome = await rejectedAsFailed(
          bots.suspend(bot.userId, 'pointer')
        )
        // The list shows the bot suspended
        await queryClient.invalidateQueries({
          queryKey: chatKeys.bots(accountKey)
        })
        setNotice(
          outcome.ok ? { suspended: bot.name } : { error: outcome.error }
        )
      })()
    },
    forgetToken: () => {
      setIssued(null)
    },
    settle: async call => {
      const outcome = await call
      await queryClient.invalidateQueries({
        queryKey: chatKeys.bots(accountKey)
      })
      return outcome
    }
  }
}
