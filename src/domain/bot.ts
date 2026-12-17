export interface MyBot {
  userId: string
  deviceId: string
  masterKey: string
}

export type MyBotAnswer = MyBot | 'not_activated' | 'recovery_needed' | null

export function botOf(answer: MyBotAnswer): MyBot | null {
  return typeof answer === 'string' ? null : answer
}

export function botIdOf(userId: string): string {
  const match = /^@([^:]+):(.+)$/.exec(userId)
  return match ? `@bot_${match[1] ?? ''}:${match[2] ?? ''}` : userId
}

export function ownsBot(
  ownUserId: string,
  botUserId: string,
  myBotUserId: string | null
): boolean {
  return botUserId === (myBotUserId ?? botIdOf(ownUserId))
}

export function offersCommandsOf(
  ownUserId: string,
  botUserId: string,
  myBotUserId: string | null,
  creatorId: string | null
): boolean {
  return botUserId === creatorId || ownsBot(ownUserId, botUserId, myBotUserId)
}

export type AssistantTask = 'email' | 'task' | 'meeting'
