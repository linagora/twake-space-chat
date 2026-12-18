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

export type BotNotice = { suspended: string } | { error: BotError }

export interface IssuedToken {
  bot: BotAccount
  credentials: BotCredentials
}

const rejectedAsFailed = <T extends object>(
  call: Promise<BotOutcome<T>>
): Promise<BotOutcome<T>> =>
  call.catch(() => ({ ok: false, error: 'request_failed' }) as const)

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
        await queryClient.invalidateQueries({
          queryKey: chatKeys.bots(accountKey)
        })
        if (outcome.ok) {
          const { accessToken, deviceId } = outcome
          setIssued({ bot, credentials: { accessToken, deviceId } })
        } else if (outcome.error !== 'suspended') {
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
