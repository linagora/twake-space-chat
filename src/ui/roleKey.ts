import type { PermissionRole, RoomMemberDetail } from '@/domain/roomManagement'

export function roleKey(
  member: Pick<RoomMemberDetail, 'isOwner' | 'role'>,
  role: PermissionRole = member.role
): `permissions.${PermissionRole | 'owner'}` {
  return member.isOwner ? 'permissions.owner' : `permissions.${role}`
}
