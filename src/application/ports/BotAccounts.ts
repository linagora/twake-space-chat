import {
  type BotAccount,
  type BotCredentials,
  type BotOutcome
} from '@/domain/botAccount'

/**
 * The bot accounts of the user, kept by the side service for the owner it
 * knows from the Twake SSO token of each request (D943).
 */
export interface BotAccounts {
  fetchBots(): Promise<BotOutcome<{ bots: BotAccount[] }>>
  /** Gives the credentials of the device `SUPERVISION`, for Chat alone. */
  createBot(input: {
    slug: string
    name: string
  }): Promise<BotOutcome<{ userId: string; supervision: BotCredentials }>>
  renameBot(userId: string, name: string): Promise<BotOutcome>
  /**
   * A new token of the device `AGENT`; the previous one stops working.
   * `identityReady` says that Chat set the identity of the bot up (default:
   * true, a bot supervised before); a new bot passes it once it did (D943).
   */
  issueAgentToken(
    userId: string,
    options?: { identityReady?: boolean }
  ): Promise<BotOutcome<BotCredentials>>
  /** Deletes the device `AGENT`; the bot stays. */
  suspendBot(userId: string): Promise<BotOutcome>
  removeBot(userId: string): Promise<BotOutcome>
}
