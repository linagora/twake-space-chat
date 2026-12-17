import { type Analytics } from '@/application/ports/Analytics'
import { type BotAccounts } from '@/application/ports/BotAccounts'
import type * as BotUseCases from '@/application/useCases/botAccounts'

interface Deps {
  botAccounts: BotAccounts
  analytics: Analytics
}

export interface LazyBots {
  list: ReturnType<typeof BotUseCases.makeListBots>
  create: ReturnType<typeof BotUseCases.makeCreateBot>
  rename: ReturnType<typeof BotUseCases.makeRenameBot>
  issueAgentToken: ReturnType<typeof BotUseCases.makeIssueAgentToken>
  suspend: ReturnType<typeof BotUseCases.makeSuspendBot>
  remove: ReturnType<typeof BotUseCases.makeRemoveBot>
}

export function lazyBots(deps: Deps): LazyBots {
  const load = (): Promise<typeof BotUseCases> =>
    import('@/application/useCases/botAccounts')
  return {
    list: async () => (await load()).makeListBots(deps)(),
    create: async (...args) => (await load()).makeCreateBot(deps)(...args),
    rename: async (...args) => (await load()).makeRenameBot(deps)(...args),
    issueAgentToken: async (...args) =>
      (await load()).makeIssueAgentToken(deps)(...args),
    suspend: async (...args) => (await load()).makeSuspendBot(deps)(...args),
    remove: async (...args) => (await load()).makeRemoveBot(deps)(...args)
  }
}
