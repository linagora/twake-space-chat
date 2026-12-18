import { type BotAccounts } from '@/application/ports/BotAccounts'

export function lazyBotAccounts(
  baseUrl: string,
  getAuthorization: () => Promise<string | null>
): BotAccounts {
  const load = (): Promise<BotAccounts> =>
    import('./SideServiceBotAccounts').then(
      module => new module.SideServiceBotAccounts(baseUrl, getAuthorization)
    )
  let adapter: Promise<BotAccounts> | undefined
  const port = (): Promise<BotAccounts> =>
    (adapter ??= load().catch((error: unknown) => {
      adapter = undefined
      throw error
    }))
  return {
    fetchBots: async () => (await port()).fetchBots(),
    createBot: async input => (await port()).createBot(input),
    renameBot: async (userId, name) => (await port()).renameBot(userId, name),
    issueAgentToken: async (userId, options) =>
      (await port()).issueAgentToken(userId, options),
    superviseBot: async userId => (await port()).superviseBot(userId),
    suspendBot: async userId => (await port()).suspendBot(userId),
    removeBot: async userId => (await port()).removeBot(userId)
  }
}
