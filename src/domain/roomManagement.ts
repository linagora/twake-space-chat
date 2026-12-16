import type { Room } from './room'

/**
 * What the user creates from the room list: a channel where everyone posts,
 * a broadcast channel where only moderators post, a voice room whose call is
 * always open (D61), or a space that holds channels (and is a channel itself, DECISION.md D2).
 */
export type NewRoomKind =
  'discussion' | 'broadcast' | 'space' | 'voice' | 'page' | 'forum'

/**
 * Who may follow a Broadcast (D90): anyone (with its public web page), on
 * invitation, or after an administrator approves the request (knock).
 */
export type PageAccess = 'open' | 'invite' | 'approval'

/** What a new Broadcast adds to a room (D90). */
export interface NewPage {
  access: PageAccess
  /** Followers react to its posts (`m.reaction` at level 0). */
  allowsReactions: boolean
  /** Its address, `#slug` and the public page `/b/slug`; open ones only. */
  slug: string
}

export interface NewRoom {
  name: string
  topic: string
  kind: NewRoomKind
  /** Created inside this space (a channel or a sub-space, D2b). */
  parentSpaceId: string | null
  /** Marked `suggested` in its space (`m.space.child`): the General of a new space. */
  isSuggested?: boolean
  /**
   * Anyone of the homeserver finds it in the public directory (Spotchat)
   * and may join it. Off unless the user asks (D42).
   */
  isPublic?: boolean
  /**
   * End-to-end encrypted from its creation (D187); never with `isPublic`, a
   * public room being in the clear.
   */
  isEncrypted?: boolean
  /** Set for a Broadcast (`kind: 'page'`). */
  page?: NewPage
}

/** Power level of a moderator, the level to post in a broadcast channel. */
export const MODERATOR_LEVEL = 50
export const ADMIN_LEVEL = 100
/** Level of an « Admin »: the owner who handed the room over, or a member promoted by the owner (D680, D706). */
export const HANDED_OVER_OWNER_LEVEL = 80

export type CreateRoomResult<E extends string> =
  { ok: true; roomId: string } | { ok: false; error: E }

/** A room of two and the conversation with its person (PR #1379). */
export interface ConversationLink {
  peerId: string
  conversationRoomId: string
  /** Their rooms of two that hold messages, the conversation apart. */
  formerRoomIds: readonly string[]
}

/** Whether a Matrix id is of another server; an unknown one counts as such. */
export function isOnOtherServer(
  userId: string | null,
  ownUserId: string
): boolean {
  const serverOf = (id: string): string => id.slice(id.indexOf(':') + 1)
  return userId === null || serverOf(userId) !== serverOf(ownUserId)
}

/** An invitation the user received and has not answered. */
export interface RoomInvite {
  roomId: string
  name: string
  /** Who invited, when the server says: the id, as a name can be copied. */
  inviterId: string | null
  /** Not joined by itself: the person answers (D556). */
  isExternal: boolean
  isSpace: boolean
  isDirect: boolean
  /** The inviter is on the ignore list of the user (D186). */
  isIgnored?: boolean
}

export type MemberRole = 'admin' | 'moderator' | 'member'

export interface RoomMemberDetail {
  userId: string
  name: string
  /** The Matrix name, when the user gave the person another (D302). */
  matrixName?: string
  avatarUrl: string | null
  powerLevel: number
  role: MemberRole
  /** Invited, not joined yet. */
  isInvited: boolean
  /** Announces commands in the room (MSC4332), or its id says so. */
  isBot: boolean
  /** Below the level that posts: reads, never writes. */
  isReadOnly: boolean
  /** Creator of the room (room v12): never banned, above every level. */
  isCreator: boolean
  /** The word « Owner » is shown: a creator of a room v12, or below v12 the sole joined member at level 100 (D680). */
  isOwner: boolean
}

/** The power level that gives a role: « Admin » is 80, below the owner who keeps 100 (D706). */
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

/**
 * Who can join a room: invitation only, on request (knock) or anyone. Any
 * other rule (`restricted` to the members of a space…) is `other`: the screen
 * shows it and never offers to replace it (D516).
 */
export type JoinRuleChoice = 'invite' | 'knock' | 'public'

export interface RoomAccess {
  joinRule: JoinRuleChoice | 'other'
  /** Listed in the public room directory of the homeserver. */
  isListed: boolean
}

/** What the power levels let the user do in a room. */
export interface RoomPermissions {
  canInvite: boolean
  /** Remove a member of a lower level. */
  canRemove: boolean
  /** Ban a member of a lower level. */
  canBan: boolean
  /** Change the power level of a member of a lower level. */
  canSetLevels: boolean
  /** The level of a read-only member: just below the one that posts. */
  readOnlyLevel: number
  /** The level of a member who posts, set back by « Allow to post ». */
  defaultLevel: number
  /** Delete the messages of others (`redact`, 50 unless the room says so). */
  canRedact: boolean
  /** Name, topic and avatar. */
  canEditSettings: boolean
  /** Turn the encryption on: never in a public room (D203). */
  canEncrypt: boolean
  /** Change who can join (`m.room.join_rules`, D516). */
  canSetJoinRules: boolean
  /** List it in the room directory: Synapse asks the level of the canonical alias. */
  canSetListing: boolean
  /** Add rooms to it, when it is a space. */
  canAddChildren: boolean
  ownPowerLevel: number
  /** Notify everyone with « @room » (`notifications.room`, 50 by default). */
  canMentionEveryone: boolean
  /**
   * The Matrix space of a Twake Space space, or its General room: its
   * members follow those of Twake Space, never added or removed here.
   */
  isManagedBySpace: boolean
  /**
   * Hand the room over to another member (D95): only below room v12, where
   * the creators cannot be demoted, and for the sole owner.
   */
  canTransferOwnership: boolean
  /**
   * Make a member an owner beside the creators (D346): from room v12, where
   * ownership cannot be handed over, for an owner of the room.
   */
  canAddOwner: boolean
}

/** The owner of a room: may invite, at the top power level. */
export function isRoomOwner(permissions: RoomPermissions): boolean {
  return permissions.canInvite && permissions.ownPowerLevel >= ADMIN_LEVEL
}

/** The user may remove this member: someone else, of a lower level. */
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

/**
 * The user may change the role of this member: someone else, joined, not a
 * creator, of a lower level, when the room lets them send power levels. It
 * holds in a room managed by a space too: the roles stay Matrix's.
 */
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

/** The roles offered for this member: the other ones, never above the user's own level. */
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

/** The user may ban this member: someone else, of a lower level, not a creator. */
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

/**
 * The user may make this member read-only, or let them post again. Not in a
 * broadcast room, where members already cannot post (events_default above users_default).
 */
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

/**
 * What « Edit » offers its owner about ownership (D346): hand the room over
 * below v12 (D95), add an owner from v12, where the creators stay owners.
 */
export function ownershipAction(
  permissions: RoomPermissions
): 'transfer' | 'addOwner' | null {
  if (permissions.canTransferOwnership) return 'transfer'
  return permissions.canAddOwner ? 'addOwner' : null
}

/** The member may receive that action: joined, someone else, not yet an owner. */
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

/** The user may hand the room over to this member: someone else, joined. */
export function canTransferTo(
  member: RoomMemberDetail,
  permissions: RoomPermissions,
  isSelf: boolean
): boolean {
  return permissions.canTransferOwnership && !isSelf && !member.isInvited
}

/**
 * What a member shows in the Permissions view (D-roles): the three roles and
 * « Read only » (below the level that posts); the creator is « Owner »,
 * shown by `isCreator`.
 */
export type PermissionRole = MemberRole | 'readOnly'

/** Owners, Admins and Moderators: those « Assign roles » lists and counts. */
export function hasStaffRole(member: RoomMemberDetail): boolean {
  return member.isCreator || member.role !== 'member'
}

export function permissionRoleOf(
  member: RoomMemberDetail,
  permissions: Pick<RoomPermissions, 'readOnlyLevel' | 'defaultLevel'>
): PermissionRole {
  // Where members cannot post (a Broadcast), every plain member reads only
  const membersPost = permissions.readOnlyLevel < permissions.defaultLevel
  return member.role === 'member' && (member.isReadOnly || !membersPost)
    ? 'readOnly'
    : member.role
}

/**
 * The roles the user may give: never above their own level; « Read only »
 * only where members post (not in a broadcast, where none does).
 */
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

/** What the Moderator and Admin roles let someone do, listed in « Assign roles ». */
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

/** The power level each action asks for in this room. */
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

/** A room listed in a space, joined or not (the space hierarchy). */
export interface SpaceChild {
  roomId: string
  name: string
  topic: string | null
  avatarUrl: string | null
  memberCount: number
  isSpace: boolean
  isJoined: boolean
  /**
   * The user may join it without an invitation: open to anyone (`public`)
   * or to the members of the space (`restricted`, D17).
   */
  isJoinable: boolean
}

/**
 * A room of the public directory of the homeserver: anyone may join it, or
 * ask to (`approval`, join rule `knock`).
 */
export interface PublicRoom {
  roomId: string
  /** Its address (#general:server), when it has one. */
  alias: string | null
  name: string
  topic: string | null
  memberCount: number
  access: 'open' | 'approval'
  /** A space (or sub-space), a Broadcast, or any other channel. */
  kind: 'space' | 'broadcast' | 'channel'
}

/**
 * A room seen from outside, by its id or its address (MSC3266 summary): what
 * a link shows before the user joins it, whatever server holds it.
 */
export interface RoomPreview extends PublicRoom {
  /** The mxc of its picture. */
  avatarUrl: string | null
  isJoined: boolean
  /** The user asked to join it and waits for an answer (knock). */
  hasAsked?: true
}

/** A Broadcast of the public directory: open, or followed on approval. */
export type PublicPage = PublicRoom & Pick<RoomPreview, 'avatarUrl'>

/** Someone who asks to follow a Broadcast on approval (knock). */
export interface FollowRequest {
  userId: string
  name: string
  avatarUrl: string | null
}

/**
 * How the public page of a Broadcast looks (D90), in its state
 * `app.twake.chat.page_style`. Its picture is the avatar of the room and its
 * description the topic.
 */
export interface PageStyle {
  /** `mxc://` URI of the cover image. */
  coverUrl: string | null
  /** `#rrggbb`. */
  accentColor: string | null
}

/** The address of a public page: lowercase letters, digits and dashes. */
export function isValidSlug(slug: string): boolean {
  return /^[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?$/.test(slug)
}

/**
 * The switch of the public page applies to a room whose history anyone reads
 * and that anyone may join, in the clear: never a direct chat, a space, or a
 * room on invitation (D178, D388).
 */
export function canHavePublicPage(room: Room): boolean {
  return (
    room.isWorldReadable === true &&
    room.isOpenToAll === true &&
    room.isEncrypted !== true &&
    !room.isSpace &&
    room.kind !== 'direct'
  )
}

/**
 * The path of the public page of a room on twake-chat-side-service (D112,
 * D398): `/b/<slug>` for a room with an address, `/b/<room id>` otherwise.
 * Null when the room has none.
 */
export function publicPagePath(room: Room): string | null {
  if (room.hasPublicPage !== true || !canHavePublicPage(room)) return null
  const slug = room.alias?.slice(1, room.alias.indexOf(':'))
  return `/b/${slug !== undefined && isValidSlug(slug) ? slug : encodeURIComponent(room.id)}`
}

/** An address made of a name: « Le Figaro ! » gives `le-figaro`. */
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

/**
 * `@name:server`, the id of a Matrix user typed by hand; null otherwise.
 * The grammar of the spec: a localpart of printable ASCII but « : » (the
 * historical ids too), a host name or an IP, an optional port.
 */
export function parseMatrixUserId(text: string): string | null {
  const trimmed = text.trim()
  return /^@[\x21-\x39\x3B-\x7E]+:(?:[A-Za-z0-9.-]+|\[[0-9A-Fa-f:.]+\])(?::\d{1,5})?$/.test(
    trimmed
  )
    ? trimmed
    : null
}
