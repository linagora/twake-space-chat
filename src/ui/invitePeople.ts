import { type ChatApp } from '@/app/createChatApp'

import { type InviteRole } from './InviteRoles'

export async function invitePeople(
  app: ChatApp,
  roomId: string,
  userIds: readonly string[],
  roles: ReadonlyMap<string, InviteRole>
): Promise<{
  failed: string[]
  reason: string | undefined
  levelError: string | undefined
}> {
  const failed: string[] = []
  let reason: string | undefined
  let levelError: string | undefined
  for (const userId of userIds) {
    const result = await app.members.inviteMember(roomId, userId, 'pointer')
    if (!result.ok) {
      failed.push(userId)
      reason = result.error
      continue
    }
    const role = roles.get(userId)
    if (role === undefined || role === 'reader') continue
    const level = await app.members.setMemberRole(
      roomId,
      userId,
      role,
      'pointer'
    )
    if (!level.ok) levelError = level.error
  }
  return { failed, reason, levelError }
}
