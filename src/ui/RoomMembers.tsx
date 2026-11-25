import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type ReactElement } from 'react'
import { useSearchParams } from 'react-router'

import { Forbidden, Icon, Trash } from '@linagora/twake-icons'
import {
  Alert,
  Button,
  List,
  ListItem,
  ListItemButton,
  ListItemText,
  Typography
} from '@linagora/twake-mui'

import {
  canBanMember,
  canManageMember,
  NO_PERMISSIONS,
  type RoomMemberDetail,
  type RoomPermissions
} from '@/domain/roomManagement'
import { AddRowContent } from '@/ds/AddRowContent/AddRowContent'
import { useDense } from '@/ds/Density/Density'
import { HoverRow, Reveal, RowButton } from '@/ds/HoverRow/HoverRow'
import { IconAction } from '@/ds/IconAction/IconAction'
import { roomAvatarSize } from '@/ds/RoomRow/RoomRow'
import { Stack } from '@/ds/Stack/Stack'
import { TwoLineCut } from '@/ds/TwoLineCut/TwoLineCut'
import { capitalisedName } from '@/ds/capitalisedName'

import { AddMembersDialog } from './AddMembersDialog'
import { ConfirmDialog } from './ConfirmDialog'
import { PersonAvatar } from './PersonAvatar'
import { useChatApp } from './chatAppContext'
import { describeError } from './describeError'
import {
  bannedQuery,
  chatKeys,
  membersQuery,
  permissionsQuery
} from './queries'
import { roleKey } from './roleKey'
import { useI18n, type Translate } from './useI18n'
import { useIsMyAssistant } from './useMyBot'

/** The picture and name of a member: a press opens their profile. */
function MemberIdentity({
  member,
  roomId,
  isAssistant
}: {
  member: RoomMemberDetail
  roomId: string
  isAssistant: boolean
}): ReactElement {
  const { app } = useChatApp()
  const isDense = useDense()
  const [, setSearchParams] = useSearchParams()
  return (
    <RowButton
      data-testid="member-open"
      onClick={() => {
        app.profile.trackProfileOpened(roomId, 'member', 'pointer')
        setSearchParams({ user: member.userId })
      }}
    >
      <PersonAvatar
        name={member.name}
        mxcUrl={member.avatarUrl}
        size={roomAvatarSize(0, isDense)}
        inButton
        isAssistant={isAssistant}
        presenceOf={member.userId}
      />
      <ListItemText
        primary={member.name}
        // Its server in view, under the local part in a narrow row (#1205):
        // `@alice:linagora.com` never reads as `…com.evil.example` (D632)
        secondary={
          <TwoLineCut
            start={member.userId.slice(0, member.userId.indexOf(':'))}
            end={member.userId.slice(member.userId.indexOf(':'))}
          />
        }
        slotProps={{
          // Cut by an ellipsis, whole on hover
          primary: {
            className: capitalisedName(member.name),
            variant: 'body1',
            color: 'text.primary',
            noWrap: true,
            title: member.name
          },
          secondary: {
            variant: 'body2',
            color: 'text.secondary',
            noWrap: true,
            title: member.userId
          }
        }}
      />
    </RowButton>
  )
}

/** What sets a member apart, beside their name; a plain member has none. */
function memberBadge(member: RoomMemberDetail, t: Translate): string | null {
  if (member.isInvited) return t('members.invited')
  if (member.isReadOnly) return t('members.readOnly')
  return member.role === 'member' ? null : t(roleKey(member))
}

/** A control of a member's row, inside its `Reveal`. */
function MemberAction({
  label,
  icon,
  onClick,
  'data-testid': testId
}: {
  label: string
  icon: typeof Trash
  onClick: () => void
  'data-testid': string
}): ReactElement {
  return (
    <IconAction
      size="small"
      label={label}
      data-testid={testId}
      onClick={onClick}
    >
      <Icon icon={icon} size={14} />
    </IconAction>
  )
}

function MemberRow({
  member,
  roomId,
  permissions,
  onBan,
  onRemove
}: {
  member: RoomMemberDetail
  roomId: string
  permissions: RoomPermissions
  onBan: (member: RoomMemberDetail) => void
  onRemove: (member: RoomMemberDetail) => void
}): ReactElement {
  const assistant = useIsMyAssistant()
  const { t } = useI18n()
  const { app, userId } = useChatApp()
  const isSelf = member.userId === userId
  const badge = memberBadge(member, t)
  const canBan = app.bansEnabled && canBanMember(member, permissions, isSelf)
  const canRemove = canManageMember(member, permissions, isSelf)
  return (
    <ListItem data-testid="member" divider>
      <HoverRow>
        <MemberIdentity
          member={member}
          roomId={roomId}
          isAssistant={assistant.isUser(member.userId)}
        />
        {badge ? (
          <Typography variant="caption" color="text.secondary" noWrap>
            {badge}
          </Typography>
        ) : null}
        {canBan || canRemove ? (
          // Over the badge on hover: at rest the badge ends every row alike
          <Reveal>
            {canBan ? (
              <MemberAction
                label={t('members.banName', { name: member.name })}
                data-testid="member-ban"
                icon={Forbidden}
                onClick={() => {
                  onBan(member)
                }}
              />
            ) : null}
            {canRemove ? (
              <MemberAction
                label={t('members.remove', { name: member.name })}
                data-testid="member-remove"
                icon={Trash}
                onClick={() => {
                  onRemove(member)
                }}
              />
            ) : null}
          </Reveal>
        ) : null}
      </HoverRow>
    </ListItem>
  )
}

function BannedMembers({
  members,
  roomId,
  canUnban,
  onUnban
}: {
  members: readonly RoomMemberDetail[]
  roomId: string
  canUnban: boolean
  onUnban: (member: RoomMemberDetail) => void
}): ReactElement {
  const { t } = useI18n()
  const isDense = useDense()
  return (
    <Stack data-testid="banned-members">
      <Stack paddingX={2} paddingY={1}>
        <Typography variant="subtitle2" component="h3">
          {t('members.banned')}
        </Typography>
      </Stack>
      <List dense={isDense}>
        {members.map(member => (
          <ListItem key={member.userId} data-testid="banned-member" divider>
            <MemberIdentity
              member={member}
              roomId={roomId}
              isAssistant={false}
            />
            {canUnban ? (
              <Button
                size="small"
                aria-label={t('members.unbanName', { name: member.name })}
                data-testid="member-unban"
                onClick={() => {
                  onUnban(member)
                }}
              >
                {t('members.unban')}
              </Button>
            ) : null}
          </ListItem>
        ))}
      </List>
    </Stack>
  )
}

/** What the list has to say above its rows. */
function MembersNotices({
  isManagedBySpace,
  problem
}: {
  isManagedBySpace: boolean
  problem: string | null
}): ReactElement {
  const { t } = useI18n()
  return (
    <>
      {isManagedBySpace ? (
        <Stack paddingX={2} paddingY={1}>
          <Alert severity="info" data-testid="members-from-space">
            {t('members.fromSpace')}
          </Alert>
        </Stack>
      ) : null}
      {problem ? (
        <Alert severity="error" role="alert">
          {problem}
        </Alert>
      ) : null}
    </>
  )
}

function AddMembersRow({
  isBroadcast,
  onClick
}: {
  isBroadcast: boolean
  onClick: () => void
}): ReactElement {
  const { t } = useI18n()
  return (
    <ListItem disablePadding divider>
      <ListItemButton data-testid="invite-member" onClick={onClick}>
        <AddRowContent
          label={t(isBroadcast ? 'members.inviteReaders' : 'members.add')}
        />
      </ListItemButton>
    </ListItem>
  )
}

const CONFIRM_KEYS = {
  ban: {
    title: 'members.banTitle',
    text: 'members.banText',
    confirm: 'members.ban',
    testId: 'ban-member-confirm'
  },
  remove: {
    title: 'members.removeTitle',
    text: 'members.removeText',
    confirm: 'members.removeConfirm',
    testId: 'remove-member-confirm'
  }
} as const

/** Asks before banning or removing `member`; closed without one. */
function ConfirmMember({
  action,
  member,
  onClose,
  onConfirm
}: {
  action: keyof typeof CONFIRM_KEYS
  member: RoomMemberDetail | null
  onClose: () => void
  onConfirm: (member: RoomMemberDetail) => void
}): ReactElement {
  const { t } = useI18n()
  const keys = CONFIRM_KEYS[action]
  return (
    <ConfirmDialog
      data-testid={keys.testId}
      open={member !== null}
      title={t(keys.title, { name: member?.name ?? '' })}
      text={t(keys.text)}
      confirmLabel={t(keys.confirm)}
      onClose={onClose}
      onConfirm={() => {
        if (member) onConfirm(member)
      }}
    />
  )
}

/**
 * The members of a room, as the Flutter Twake Chat: « Add members » first,
 * then each one with their Matrix id and role; remove by rights.
 */
export function RoomMembers({
  roomId,
  spaceId,
  isBroadcast = false
}: {
  roomId: string
  /** A feed: its people are readers, « Invite readers ». */
  isBroadcast?: boolean
  /** The space of the room, whose members « Add members » offers. */
  spaceId?: string
}): ReactElement {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const { bansEnabled } = app
  // The avatars of the room list, Comfortable or Compact (D328)
  const isDense = useDense()
  const queryClient = useQueryClient()
  const [removing, setRemoving] = useState<RoomMemberDetail | null>(null)
  const [banning, setBanning] = useState<RoomMemberDetail | null>(null)
  const [isAdding, setIsAdding] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const { data: members = [] } = useQuery(membersQuery(app, accountKey, roomId))
  const { data: banned = [] } = useQuery({
    ...bannedQuery(app, accountKey, roomId),
    enabled: bansEnabled
  })
  // Until they are read, the user may do nothing
  const { data: permissions = NO_PERMISSIONS } = useQuery(
    permissionsQuery(app, accountKey, roomId)
  )
  const refresh = (): void => {
    void queryClient.invalidateQueries({
      queryKey: chatKeys.members(accountKey, roomId)
    })
  }
  const report = (result: { ok: boolean; error?: string }): void => {
    if (result.ok) refresh()
    else
      setProblem(
        t('members.failed', { reason: describeError(t, result.error) })
      )
  }

  return (
    <Stack data-testid="room-members">
      <MembersNotices
        isManagedBySpace={permissions.isManagedBySpace}
        problem={problem}
      />
      <List dense={isDense}>
        {permissions.canInvite ? (
          <AddMembersRow
            isBroadcast={isBroadcast}
            onClick={() => {
              setProblem(null)
              setIsAdding(true)
            }}
          />
        ) : null}
        {members.map(member => (
          <MemberRow
            key={member.userId}
            member={member}
            roomId={roomId}
            permissions={permissions}
            onBan={setBanning}
            onRemove={setRemoving}
          />
        ))}
      </List>
      {bansEnabled && banned.length > 0 ? (
        <BannedMembers
          members={banned}
          roomId={roomId}
          canUnban={permissions.canBan}
          onUnban={member => {
            setProblem(null)
            void app.members
              .unbanMember(roomId, member.userId, 'pointer')
              .then(report)
          }}
        />
      ) : null}
      {isAdding ? (
        <AddMembersDialog
          roomId={roomId}
          spaceId={spaceId}
          isBroadcast={isBroadcast}
          canSetLevels={permissions.canSetLevels}
          ownPowerLevel={permissions.ownPowerLevel}
          memberIds={new Set(members.map(member => member.userId))}
          onClose={() => {
            setIsAdding(false)
          }}
          onInvited={refresh}
        />
      ) : null}
      <ConfirmMember
        action="ban"
        member={banning}
        onClose={() => {
          setBanning(null)
        }}
        onConfirm={member => {
          void app.members
            .banMember(roomId, member.userId, 'pointer')
            .then(report)
        }}
      />
      <ConfirmMember
        action="remove"
        member={removing}
        onClose={() => {
          setRemoving(null)
        }}
        onConfirm={member => {
          void app.members
            .removeMember(roomId, member.userId, 'pointer')
            .then(report)
        }}
      />
    </Stack>
  )
}
