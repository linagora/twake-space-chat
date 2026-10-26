/**
 * The assistant of the user (DECISION.md D27): one bot per user, a Matrix
 * account provisioned by the harness, which only its owner invokes.
 */
export interface MyBot {
  userId: string
  /** The device of the bot on the shared agent, attested by the harness. */
  deviceId: string
  /** The master cross-signing key of the bot, as the harness knows it. */
  masterKey: string
}

/**
 * What the harness answers for the assistant: the bot, `not_activated` while
 * the user has none (never created, or deleted) and may create it,
 * `recovery_needed` while its identity waits for its owner to ask for it
 * back (the agent lost it), or null without one.
 */
export type MyBotAnswer = MyBot | 'not_activated' | 'recovery_needed' | null

/** The bot of an answer, null while it waits to be created or recovered. */
export function botOf(answer: MyBotAnswer): MyBot | null {
  return typeof answer === 'string' ? null : answer
}

/** `@bot_<localpart>:<server>`: the id of the bot of a user (D27). */
export function botIdOf(userId: string): string {
  const match = /^@([^:]+):(.+)$/.exec(userId)
  return match ? `@bot_${match[1] ?? ''}:${match[2] ?? ''}` : userId
}

/**
 * Whether a bot belongs to the user: the one the harness gave them, or,
 * without it, the one named after them. The commands of a bot are offered to
 * its owner only, those of the creator to everyone (`offersCommandsOf`).
 */
export function ownsBot(
  ownUserId: string,
  botUserId: string,
  myBotUserId: string | null
): boolean {
  return botUserId === (myBotUserId ?? botIdOf(ownUserId))
}

/**
 * Whether the composer offers the commands of a bot to the user (D151):
 * those of their own bot, and those of the creator of the platform
 * (`ASSISTANT_CREATOR_USER_ID`), which every user talks to to make theirs.
 * A null `creatorId`: no creator.
 */
export function offersCommandsOf(
  ownUserId: string,
  botUserId: string,
  myBotUserId: string | null,
  creatorId: string | null
): boolean {
  return botUserId === creatorId || ownsBot(ownUserId, botUserId, myBotUserId)
}

/** What the user asks the assistant to do with a message (D201). */
export type AssistantTask = 'email' | 'task' | 'meeting'
