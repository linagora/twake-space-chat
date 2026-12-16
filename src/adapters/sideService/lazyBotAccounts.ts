import { type BotAccounts } from '@/application/ports/BotAccounts'

/**
 * The bot accounts of the side service, fetched as a chunk of their own at
 * the first call (D943): only Settings › Bots, opened by some, ever calls
 * them, so the first page does not carry the adapter.
 *
 * How it works: each method waits for `import()` of the adapter, then passes
 * the call on; the module is loaded once and kept, unless the load failed.
 *
 * Used by: wireChatApp.
 */
export function lazyBotAccounts(
  baseUrl: string,
  getAuthorization: () => Promise<string | null>
): BotAccounts {
  const load = (): Promise<BotAccounts> =>
    import('./SideServiceBotAccounts').then(
      module => new module.SideServiceBotAccounts(baseUrl, getAuthorization)
    )
  let adapter: Promise<BotAccounts> | undefined
  // A failed load is forgotten: the next call imports the chunk again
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
    suspendBot: async userId => (await port()).suspendBot(userId),
    removeBot: async userId => (await port()).removeBot(userId)
  }
}
