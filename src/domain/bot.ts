/**
 * The assistant of the user (DECISION.md D27): one bot per user, a Matrix
 * account provisioned by ToM, which only its owner invokes.
 */
export interface MyBot {
  userId: string
  /** The device of the bot on the shared agent, attested by ToM. */
  deviceId: string
  /** The master cross-signing key the bot publishes, as ToM knows it. */
  masterKey: string
}

/** `@bot_<localpart>:<server>`: the id of the bot of a user (D27). */
export function botIdOf(userId: string): string {
  const match = /^@([^:]+):(.+)$/.exec(userId)
  return match ? `@bot_${match[1] ?? ''}:${match[2] ?? ''}` : userId
}

/**
 * Whether a bot belongs to the user: the one ToM gave them, or, without
 * ToM, the one named after them. The commands of a bot are offered to its
 * owner only.
 */
export function ownsBot(
  ownUserId: string,
  botUserId: string,
  myBotUserId: string | null
): boolean {
  return botUserId === (myBotUserId ?? botIdOf(ownUserId))
}
