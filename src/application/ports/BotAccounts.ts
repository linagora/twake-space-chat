import {
  type BotAccount,
  type BotCredentials,
  type BotOutcome
} from '@/domain/botAccount'

export interface BotAccounts {
  fetchBots(): Promise<BotOutcome<{ bots: BotAccount[] }>>
  createBot(input: {
    slug: string
    name: string
  }): Promise<BotOutcome<{ userId: string; supervision: BotCredentials }>>
  renameBot(userId: string, name: string): Promise<BotOutcome>
  issueAgentToken(
    userId: string,
    options?: { identityReady?: boolean }
  ): Promise<BotOutcome<BotCredentials>>
  superviseBot(userId: string): Promise<BotOutcome<BotCredentials>>
  suspendBot(userId: string): Promise<BotOutcome>
  removeBot(userId: string): Promise<BotOutcome>
}
