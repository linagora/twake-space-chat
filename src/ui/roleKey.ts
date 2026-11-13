import type { PermissionRole, RoomMemberDetail } from '@/domain/roomManagement'

/**
 * The i18n key of the role word of a member, one rule for every screen: the
 * owner (`isOwner`: the creator of the room, or the member it was handed
 * to) is « Owner », whatever their level; the others are named after
 * their role (Admin, Moderator, Member). `role` defaults to the member's own;
 * « Assign roles » passes `permissionRoleOf(...)` to add « Read only ».
 * Used by: RoomMembers, ProfilePanel, RoomPermissions, RoomOwnershipDialog.
 */
export function roleKey(
  member: Pick<RoomMemberDetail, 'isOwner' | 'role'>,
  role: PermissionRole = member.role
): `permissions.${PermissionRole | 'owner'}` {
  return member.isOwner ? 'permissions.owner' : `permissions.${role}`
}
