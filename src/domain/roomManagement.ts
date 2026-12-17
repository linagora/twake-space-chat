import type { Room } from './room'

export type NewRoomKind =
  'discussion' | 'broadcast' | 'space' | 'voice' | 'page' | 'forum'

export type PageAccess = 'open' | 'invite' | 'approval'

export interface NewPage {
  access: PageAccess
  allowsReactions: boolean
  slug: string
}

export interface NewRoom {
  name: string
  topic: string
  kind: NewRoomKind
  parentSpaceId: string | null
  isSuggested?: boolean
  isPublic?: boolean
  isEncrypted?: boolean
  page?: NewPage
}

export const MODERATOR_LEVEL = 50
export const ADMIN_LEVEL = 100
export const HANDED_OVER_OWNER_LEVEL = 80

export type CreateRoomResult<E extends string> =
  { ok: true; roomId: string } | { ok: false; error: E }

export interface ConversationLink {
  peerId: string
  conversationRoomId: string
  formerRoomIds: readonly string[]
}

export function isOnOtherServer(
  userId: string | null,
  ownUserId: string
): boolean {
  const serverOf = (id: string): string => id.slice(id.indexOf(':') + 1)
  return userId === null || serverOf(userId) !== serverOf(ownUserId)
}

export interface RoomInvite {
  roomId: string
  name: string
  inviterId: string | null
  isExternal: boolean
  isSpace: boolean
  isDirect: boolean
  isIgnored?: boolean
}

export type MemberRole = 'admin' | 'moderator' | 'member'

export interface RoomMemberDetail {
  userId: string
  name: string
  matrixName?: string
  avatarUrl: string | null
  powerLevel: number
  role: MemberRole
  isInvited: boolean
  isBot: boolean
  isReadOnly: boolean
  isCreator: boolean
  isOwner: boolean
}

export function levelOfRole(role: MemberRole): number {
  return role === 'admin'
    ? HANDED_OVER_OWNER_LEVEL
    : role === 'moderator'
      ? MODERATOR_LEVEL
      : 0
}

export function computeRole(powerLevel: number): MemberRole {
  if (powerLevel >= HANDED_OVER_OWNER_LEVEL) return 'admin'
  if (powerLevel >= MODERATOR_LEVEL) return 'moderator'
  return 'member'
}

export type JoinRuleChoice = 'invite' | 'knock' | 'public'

export interface RoomAccess {
  joinRule: JoinRuleChoice | 'other'
  isListed: boolean
}

export interface RoomPermissions {
  canInvite: boolean
  canRemove: boolean
  canBan: boolean
  canSetLevels: boolean
  readOnlyLevel: number
  defaultLevel: number
  canRedact: boolean
  canEditSettings: boolean
  canEncrypt: boolean
  canSetJoinRules: boolean
  canSetListing: boolean
  canAddChildren: boolean
  ownPowerLevel: number
  canMentionEveryone: boolean
  isManagedBySpace: boolean
  canTransferOwnership: boolean
  canAddOwner: boolean
}

export function isRoomOwner(permissions: RoomPermissions): boolean {
  return permissions.canInvite && permissions.ownPowerLevel >= ADMIN_LEVEL
}

export function canManageMember(
  member: RoomMemberDetail,
  permissions: RoomPermissions,
  isSelf: boolean
): boolean {
  return (
    !isSelf &&
    permissions.canRemove &&
    member.powerLevel < permissions.ownPowerLevel
  )
}

export function canChangeRole(
  member: RoomMemberDetail,
  permissions: RoomPermissions,
  isSelf: boolean
): boolean {
  return (
    !isSelf &&
    permissions.canSetLevels &&
    !member.isInvited &&
    !member.isCreator &&
    member.powerLevel < permissions.ownPowerLevel
  )
}

export function assignableRoles(
  member: RoomMemberDetail,
  permissions: RoomPermissions,
  isSelf: boolean
): MemberRole[] {
  if (!canChangeRole(member, permissions, isSelf)) return []
  return (['admin', 'moderator', 'member'] as const).filter(
    role =>
      role !== member.role && levelOfRole(role) <= permissions.ownPowerLevel
  )
}

export function canBanMember(
  member: RoomMemberDetail,
  permissions: RoomPermissions,
  isSelf: boolean
): boolean {
  return (
    !isSelf &&
    permissions.canBan &&
    !member.isCreator &&
    member.powerLevel < permissions.ownPowerLevel
  )
}

export function canSetReadOnly(
  member: RoomMemberDetail,
  permissions: RoomPermissions,
  isSelf: boolean
): boolean {
  return (
    !isSelf &&
    permissions.canSetLevels &&
    permissions.readOnlyLevel < permissions.defaultLevel &&
    !member.isCreator &&
    member.powerLevel < permissions.ownPowerLevel
  )
}

export function ownershipAction(
  permissions: RoomPermissions
): 'transfer' | 'addOwner' | null {
  if (permissions.canTransferOwnership) return 'transfer'
  return permissions.canAddOwner ? 'addOwner' : null
}

export function canTakeOwnership(
  member: RoomMemberDetail,
  permissions: RoomPermissions,
  isSelf: boolean
): boolean {
  return ownershipAction(permissions) === 'transfer'
    ? canTransferTo(member, permissions, isSelf)
    : canChangeRole(member, permissions, isSelf) &&
        levelOfRole('admin') > member.powerLevel
}

export function canTransferTo(
  member: RoomMemberDetail,
  permissions: RoomPermissions,
  isSelf: boolean
): boolean {
  return permissions.canTransferOwnership && !isSelf && !member.isInvited
}

export type PermissionRole = MemberRole | 'readOnly'

export function hasStaffRole(member: RoomMemberDetail): boolean {
  return member.isCreator || member.role !== 'member'
}

export function permissionRoleOf(
  member: RoomMemberDetail,
  permissions: Pick<RoomPermissions, 'readOnlyLevel' | 'defaultLevel'>
): PermissionRole {
  const membersPost = permissions.readOnlyLevel < permissions.defaultLevel
  return member.role === 'member' && (member.isReadOnly || !membersPost)
    ? 'readOnly'
    : member.role
}

export function givenRoles(
  permissions: Pick<
    RoomPermissions,
    'ownPowerLevel' | 'readOnlyLevel' | 'defaultLevel'
  >
): PermissionRole[] {
  return [
    ...(['admin', 'moderator', 'member'] as const).filter(
      role => levelOfRole(role) <= permissions.ownPowerLevel
    ),
    ...(permissions.readOnlyLevel < permissions.defaultLevel
      ? (['readOnly'] as const)
      : [])
  ]
}

export type RoleAction =
  | 'removeMember'
  | 'deleteMessages'
  | 'pinMessage'
  | 'startCall'
  | 'changeName'
  | 'changeDescription'
  | 'changeAvatar'
  | 'changeHistory'
  | 'assignRoles'

export type ActionLevels = Record<RoleAction, number>

export const ROLE_ACTIONS = {
  moderator: ['removeMember', 'deleteMessages', 'pinMessage', 'startCall'],
  admin: [
    'changeName',
    'changeDescription',
    'changeAvatar',
    'changeHistory',
    'assignRoles'
  ]
} as const satisfies Record<'moderator' | 'admin', readonly RoleAction[]>

export const NO_ACTION_LEVELS: ActionLevels = {
  removeMember: ADMIN_LEVEL,
  deleteMessages: ADMIN_LEVEL,
  pinMessage: ADMIN_LEVEL,
  startCall: ADMIN_LEVEL,
  changeName: ADMIN_LEVEL,
  changeDescription: ADMIN_LEVEL,
  changeAvatar: ADMIN_LEVEL,
  changeHistory: ADMIN_LEVEL,
  assignRoles: ADMIN_LEVEL
}

export const NO_PERMISSIONS: RoomPermissions = {
  canInvite: false,
  canRemove: false,
  canBan: false,
  canSetLevels: false,
  canRedact: false,
  readOnlyLevel: -1,
  defaultLevel: 0,
  canEditSettings: false,
  canEncrypt: false,
  canSetJoinRules: false,
  canSetListing: false,
  canAddChildren: false,
  ownPowerLevel: 0,
  canMentionEveryone: false,
  isManagedBySpace: false,
  canTransferOwnership: false,
  canAddOwner: false
}

export interface SpaceChild {
  roomId: string
  name: string
  topic: string | null
  avatarUrl: string | null
  memberCount: number
  isSpace: boolean
  isJoined: boolean
  isJoinable: boolean
}

export interface PublicRoom {
  roomId: string
  alias: string | null
  name: string
  topic: string | null
  memberCount: number
  access: 'open' | 'approval'
  kind: 'space' | 'broadcast' | 'channel'
}

export interface RoomPreview extends PublicRoom {
  avatarUrl: string | null
  isJoined: boolean
  hasAsked?: true
}

export type PublicPage = PublicRoom & Pick<RoomPreview, 'avatarUrl'>

export interface FollowRequest {
  userId: string
  name: string
  avatarUrl: string | null
}

export interface PageStyle {
  coverUrl: string | null
  accentColor: string | null
}

export function isValidSlug(slug: string): boolean {
  return /^[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?$/.test(slug)
}

export function canHavePublicPage(room: Room): boolean {
  return (
    room.isWorldReadable === true &&
    room.isOpenToAll === true &&
    room.isEncrypted !== true &&
    !room.isSpace &&
    room.kind !== 'direct'
  )
}

export function publicPagePath(room: Room): string | null {
  if (room.hasPublicPage !== true || !canHavePublicPage(room)) return null
  const slug = room.alias?.slice(1, room.alias.indexOf(':'))
  return `/b/${slug !== undefined && isValidSlug(slug) ? slug : encodeURIComponent(room.id)}`
}

export function suggestSlug(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, 64)
    .replace(/^-+|-+$/g, '')
}

export function isValidColor(color: string): boolean {
  return /^#[0-9a-f]{6}$/i.test(color)
}

export function parseMatrixUserId(text: string): string | null {
  const trimmed = text.trim()
  return /^@[\x21-\x39\x3B-\x7E]+:(?:[A-Za-z0-9.-]+|\[[0-9A-Fa-f:.]+\])(?::\d{1,5})?$/.test(
    trimmed
  )
    ? trimmed
    : null
}
