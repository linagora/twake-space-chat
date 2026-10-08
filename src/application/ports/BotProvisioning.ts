import { type MyBotAnswer } from '@/domain/bot'

/**
 * The assistant of the user, provisioned by the ToM server (DECISION.md
 * D27): created when the user activates it (D91), the same one afterwards.
 * Absent when the homeserver has no ToM.
 */
export interface BotProvisioning {
  /**
   * The assistant ToM has, never created: `not_activated` while the user has
   * none. Null when ToM has no assistant to give (no endpoint, or an error);
   * `recovery_needed` when its identity waits for `saveRecovery`. Waits
   * while the assistant is not ready yet, so a call may take a while. Once
   * ToM gave the assistant, the calls get it without asking ToM again.
   */
  fetchMyBot(): Promise<MyBotAnswer>
  /**
   * The assistant, created first when the user has none. Waits while it is
   * not ready yet, about 20 s for a new one. The next `fetchMyBot` gets the
   * assistant it gave without asking ToM again.
   */
  ensureMyBot(): Promise<MyBotAnswer>
  /**
   * Forgets what ToM gave: the next `fetchMyBot` asks it again, after the
   * keys of the assistant changed (a new device, a new identity).
   */
  forgetMyBot(): void
  /**
   * Asks for the identity of the assistant back, after the agent lost it:
   * the next `fetchMyBot` waits for it. False when ToM refused.
   */
  saveRecovery(): Promise<boolean>
  /**
   * The direct room with the assistant: where it delivers what it does on its
   * own (its home channel). Best effort: a failure only keeps the former one.
   * A room ToM recorded is not sent again.
   */
  saveHomeRoom(roomId: string): Promise<void>
}
