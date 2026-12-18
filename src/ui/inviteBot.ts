import { type ChatApp } from '@/app/createChatApp'
import { type Room } from '@/domain/room'

/**
 * Invites a bot into each of the rooms it is not a member of yet, one after
 * the other. Returns the rooms where the invitation failed (a refusal or a
 * network error), so that the caller can name them.
 *
 * Used by: BotScopeDialog, after the scope is saved.
 */
export async function inviteBotInto(
  app: ChatApp,
  botId: string,
  rooms: readonly Room[]
): Promise<Room[]> {
  const failed: Room[] = []
  for (const room of rooms) {
    if (!(await isInvited(app, botId, room))) failed.push(room)
  }
  return failed
}

async function isInvited(
  app: ChatApp,
  botId: string,
  room: Room
): Promise<boolean> {
  try {
    const members = await app.members.fetchMembers(room.id)
    // a bot already invited is not invited twice: a second Save retries only the rest
    if (members.some(member => member.userId === botId)) {
      return true
    }
    const invited = await app.members.inviteMember(room.id, botId, 'pointer')
    return invited.ok || invited.error === 'already_member'
  } catch {
    return false
  }
}
