import {
  type AnalyticsEvent,
  type InputMethod
} from '@/application/analytics/events'
import { type Analytics } from '@/application/ports/Analytics'
import { type BotAccounts } from '@/application/ports/BotAccounts'
import {
  type BotAccount,
  type BotCredentials,
  type BotOutcome,
  isValidBotName,
  isValidBotSlug
} from '@/domain/botAccount'

interface Deps {
  botAccounts: BotAccounts
  analytics: Analytics
}

type Action = Extract<AnalyticsEvent, { name: 'bot_failed' }>['action']

const INVALID = { ok: false, error: 'invalid' } as const

/** Tracks the success, or the failure with its reason (never a name nor a token). */
async function tracking<R extends BotOutcome>(
  analytics: Analytics,
  action: Action,
  done: AnalyticsEvent,
  run: () => Promise<R>
): Promise<R> {
  const outcome = await run()
  analytics.track(
    outcome.ok ? done : { name: 'bot_failed', action, errorCode: outcome.error }
  )
  return outcome
}

function refused(analytics: Analytics, action: Action): typeof INVALID {
  analytics.track({ name: 'bot_failed', action, errorCode: 'invalid' })
  return INVALID
}

export function makeListBots({
  botAccounts
}: Deps): () => Promise<BotOutcome<{ bots: BotAccount[] }>> {
  return () => botAccounts.fetchBots()
}

/** Creates a bot, after the same checks the side service makes (D944). */
export function makeCreateBot({ botAccounts, analytics }: Deps) {
  return (
    input: { slug: string; name: string },
    inputMethod: InputMethod
  ): Promise<BotOutcome<{ userId: string; supervision: BotCredentials }>> => {
    const name = input.name.trim()
    if (!isValidBotSlug(input.slug) || !isValidBotName(name)) {
      return Promise.resolve(refused(analytics, 'create'))
    }
    return tracking(
      analytics,
      'create',
      { name: 'bot_created', input: inputMethod },
      () => botAccounts.createBot({ slug: input.slug, name })
    )
  }
}

export function makeRenameBot({ botAccounts, analytics }: Deps) {
  return (
    userId: string,
    name: string,
    input: InputMethod
  ): Promise<BotOutcome> => {
    if (!isValidBotName(name)) {
      return Promise.resolve(refused(analytics, 'rename'))
    }
    return tracking(analytics, 'rename', { name: 'bot_renamed', input }, () =>
      botAccounts.renameBot(userId, name.trim())
    )
  }
}

export function makeIssueAgentToken({ botAccounts, analytics }: Deps) {
  return (
    userId: string,
    input: InputMethod,
    options?: { identityReady?: boolean }
  ): Promise<BotOutcome<BotCredentials>> =>
    tracking(
      analytics,
      'issue_token',
      { name: 'bot_agent_token_issued', input },
      () => botAccounts.issueAgentToken(userId, options)
    )
}

export function makeSuspendBot({ botAccounts, analytics }: Deps) {
  return (userId: string, input: InputMethod): Promise<BotOutcome> =>
    tracking(analytics, 'suspend', { name: 'bot_suspended', input }, () =>
      botAccounts.suspendBot(userId)
    )
}

export function makeRemoveBot({ botAccounts, analytics }: Deps) {
  return (userId: string, input: InputMethod): Promise<BotOutcome> =>
    tracking(analytics, 'remove', { name: 'bot_removed', input }, () =>
      botAccounts.removeBot(userId)
    )
}
