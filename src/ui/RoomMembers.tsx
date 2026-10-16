import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type ReactElement } from 'react'

import {
  Account,
  AssignAdmin,
  AssignModerator,
  Cross,
  Exchange,
  Forbidden,
  Icon,
  Lock,
  PersonAdd,
  Unlock
} from '@linagora/twake-icons'
import {
  Alert,
  Button,
  ContactPopover,
  List,
  ListItem,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Menu,
  MenuItem,
  Typography
} from '@linagora/twake-mui'

import { userPermalink } from '@/domain/permalink'
import {
  assignableRoles,
  canBanMember,
  canManageMember,
  canSetReadOnly,
  canTransferTo,
  type MemberRole,
  type RoomMemberDetail
} from '@/domain/roomManagement'
import { FitWidth } from '@/ds/FitWidth/FitWidth'
import { IconAction } from '@/ds/IconAction/IconAction'
import { Stack } from '@/ds/Stack/Stack'
import { MoreVert } from '@/ds/icons'

import { AddMembersDialog } from './AddMembersDialog'
import { ConfirmDialog } from './ConfirmDialog'
import { PersonAvatar } from './PersonAvatar'
import { ReasonDialog } from './ReasonDialog'
import { useChatApp } from './chatAppContext'
import { describeError } from './describeError'
import {
  bannedQuery,
  chatKeys,
  membersQuery,
  permissionsQuery
} from './queries'
import { useI18n } from './useI18n'
import { useIsMyAssistant } from './useMyBot'
import { usePerson } from './usePerson'

const ROLE_ACTION = {
  admin: 'members.makeAdmin',
  moderator: 'members.makeModerator',
  member: 'members.makeMember'
} as const satisfies Record<MemberRole, string>

const ROLE_ICON = {
  admin: AssignAdmin,
  moderator: AssignModerator,
  member: Account
} as const satisfies Record<MemberRole, unknown>

function MemberName({ member }: { member: RoomMemberDetail }): ReactElement {
  // The person card needs an e-mail: ToM knows it, Matrix does not
  const person = usePerson(member.userId)
  const email = person?.emails[0]
  const text = (
    <ListItemText
      primary={member.name}
      secondary={member.userId}
      slotProps={{
        // Cut by an ellipsis, whole on hover
        primary: {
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
  )
  return email ? (
    <FitWidth>
      <ContactPopover name={member.name} email={email}>
        <ContactPopover.Actions>
          <ContactPopover.EmailAction url={`mailto:${email}`} />
          <ContactPopover.ChatAction url={userPermalink(member.userId)} />
        </ContactPopover.Actions>
        {text}
      </ContactPopover>
    </FitWidth>
  ) : (
    text
  )
}

/**
 * The members of a room, as the Flutter Twake Chat: « Add members » first,
 * then each one with their Matrix id and role; remove by rights.
 */
export function RoomMembers({
  roomId,
  spaceId
}: {
  roomId: string
  /** The space of the room, whose members « Add members » offers. */
  spaceId?: string
}): ReactElement {
  const assistant = useIsMyAssistant()
  const { t } = useI18n()
  const { app, accountKey, userId } = useChatApp()
  const queryClient = useQueryClient()
  const [removing, setRemoving] = useState<RoomMemberDetail | null>(null)
  const [transferring, setTransferring] = useState<RoomMemberDetail | null>(
    null
  )
  // Granting the highest role asks first: only a creator of the room can take it back
  const [promoting, setPromoting] = useState<RoomMemberDetail | null>(null)
  const [banning, setBanning] = useState<RoomMemberDetail | null>(null)
  const [menu, setMenu] = useState<{
    anchor: HTMLElement
    member: RoomMemberDetail
  } | null>(null)
  const [isAdding, setIsAdding] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const { data: members = [] } = useQuery(membersQuery(app, accountKey, roomId))
  const { data: banned = [] } = useQuery(bannedQuery(app, accountKey, roomId))
  const { data: permissions } = useQuery(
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
      {permissions?.isManagedBySpace ? (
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
      <List>
        {permissions?.canInvite ? (
          <ListItem disablePadding divider>
            <ListItemButton
              data-testid="invite-member"
              onClick={() => {
                setProblem(null)
                setIsAdding(true)
              }}
            >
              <ListItemIcon>
                <Icon icon={PersonAdd} color="primary" />
              </ListItemIcon>
              <ListItemText
                primary={t('members.add')}
                slotProps={{ primary: { color: 'primary' } }}
              />
            </ListItemButton>
          </ListItem>
        ) : null}
        {members.map(member => (
          <ListItem
            key={member.userId}
            data-testid="member"
            divider
            secondaryAction={
              permissions ? (
                <Stack direction="row" align="center">
                  {canBanMember(
                    member,
                    permissions,
                    member.userId === userId
                  ) ||
                  canSetReadOnly(
                    member,
                    permissions,
                    member.userId === userId
                  ) ||
                  canTransferTo(
                    member,
                    permissions,
                    member.userId === userId
                  ) ||
                  assignableRoles(member, permissions, member.userId === userId)
                    .length > 0 ? (
                    <IconAction
                      size="small"
                      label={t('members.moreFor', { name: member.name })}
                      data-testid="member-menu"
                      onClick={event => {
                        setMenu({ anchor: event.currentTarget, member })
                      }}
                    >
                      <Icon icon={MoreVert} size={14} />
                    </IconAction>
                  ) : null}
                  {canManageMember(
                    member,
                    permissions,
                    member.userId === userId
                  ) ? (
                    <IconAction
                      size="small"
                      label={t('members.remove', { name: member.name })}
                      onClick={() => {
                        setRemoving(member)
                      }}
                    >
                      <Icon icon={Cross} size={14} />
                    </IconAction>
                  ) : null}
                </Stack>
              ) : null
            }
          >
            <Stack direction="row" align="center" gap={2} grow>
              <PersonAvatar
                name={member.name}
                mxcUrl={member.avatarUrl}
                size={48}
                isAssistant={assistant.isUser(member.userId)}
              />
              <Stack grow>
                <MemberName member={member} />
              </Stack>
              {member.role === 'member' &&
              !member.isInvited &&
              !member.isReadOnly ? null : (
                <Typography variant="caption" color="text.secondary" noWrap>
                  {member.isInvited
                    ? t('members.invited')
                    : member.isReadOnly
                      ? t('members.readOnly')
                      : t(`members.role.${member.role}`)}
                </Typography>
              )}
            </Stack>
          </ListItem>
        ))}
      </List>
      {banned.length > 0 ? (
        <Stack data-testid="banned-members">
          <Stack paddingX={2} paddingY={1}>
            <Typography variant="subtitle2" component="h3">
              {t('members.banned')}
            </Typography>
          </Stack>
          <List>
            {banned.map(member => (
              <ListItem
                key={member.userId}
                data-testid="banned-member"
                divider
                secondaryAction={
                  permissions?.canBan ? (
                    <Button
                      size="small"
                      aria-label={t('members.unbanName', { name: member.name })}
                      onClick={() => {
                        setProblem(null)
                        void app.members
                          .unbanMember(roomId, member.userId, 'pointer')
                          .then(report)
                      }}
                    >
                      {t('members.unban')}
                    </Button>
                  ) : null
                }
              >
                <Stack direction="row" align="center" gap={2} grow>
                  <PersonAvatar
                    name={member.name}
                    mxcUrl={member.avatarUrl}
                    size={48}
                  />
                  <Stack grow>
                    <MemberName member={member} />
                  </Stack>
                </Stack>
              </ListItem>
            ))}
          </List>
        </Stack>
      ) : null}
      <Menu
        anchorEl={menu?.anchor}
        open={menu !== null}
        onClose={() => {
          setMenu(null)
        }}
      >
        {menu && permissions
          ? assignableRoles(menu.member, permissions, false).map(role => (
              <MenuItem
                key={role}
                data-testid={`member-make-${role}`}
                onClick={() => {
                  const target = menu.member
                  setMenu(null)
                  setProblem(null)
                  if (role === 'admin') {
                    setPromoting(target)
                    return
                  }
                  void app.members
                    .setMemberRole(roomId, target.userId, role, 'pointer')
                    .then(report)
                }}
              >
                <ListItemIcon>
                  <Icon icon={ROLE_ICON[role]} />
                </ListItemIcon>
                {t(ROLE_ACTION[role])}
              </MenuItem>
            ))
          : null}
        {menu && permissions && canSetReadOnly(menu.member, permissions, false)
          ? [
              <MenuItem
                key="read-only"
                data-testid="member-read-only"
                onClick={() => {
                  const target = menu.member
                  setMenu(null)
                  setProblem(null)
                  void app.members
                    .setMemberReadOnly(
                      roomId,
                      target.userId,
                      !target.isReadOnly,
                      permissions,
                      'pointer'
                    )
                    .then(report)
                }}
              >
                <ListItemIcon>
                  <Icon icon={menu.member.isReadOnly ? Unlock : Lock} />
                </ListItemIcon>
                {menu.member.isReadOnly
                  ? t('members.allowToPost')
                  : t('members.makeReadOnly')}
              </MenuItem>
            ]
          : null}
        {menu && permissions && canBanMember(menu.member, permissions, false)
          ? [
              <MenuItem
                key="ban"
                data-testid="member-ban"
                onClick={() => {
                  setBanning(menu.member)
                  setMenu(null)
                }}
              >
                <ListItemIcon>
                  <Icon icon={Forbidden} />
                </ListItemIcon>
                {t('members.ban')}
              </MenuItem>
            ]
          : null}
        {menu && permissions && canTransferTo(menu.member, permissions, false)
          ? [
              <MenuItem
                key="transfer"
                data-testid="member-transfer"
                onClick={() => {
                  setTransferring(menu.member)
                  setMenu(null)
                }}
              >
                <ListItemIcon>
                  <Icon icon={Exchange} />
                </ListItemIcon>
                {t('members.transferOwnership')}
              </MenuItem>
            ]
          : null}
      </Menu>
      {banning ? (
        <ReasonDialog
          title={t('members.banTitle', { name: banning.name })}
          text={t('members.banText')}
          label={t('members.banReason')}
          confirmLabel={t('members.ban')}
          onClose={() => {
            setBanning(null)
          }}
          onConfirm={reason => {
            setProblem(null)
            void app.members
              .banMember(roomId, banning.userId, reason, 'pointer')
              .then(report)
          }}
        />
      ) : null}
      {isAdding ? (
        <AddMembersDialog
          roomId={roomId}
          spaceId={spaceId}
          memberIds={new Set(members.map(member => member.userId))}
          onClose={() => {
            setIsAdding(false)
          }}
          onInvited={refresh}
        />
      ) : null}
      <ConfirmDialog
        open={promoting !== null}
        title={t('members.makeOwnerTitle', { name: promoting?.name ?? '' })}
        text={t(
          members.find(member => member.userId === userId)?.isCreator
            ? 'members.makeOwnerText'
            : 'members.makeOwnerTextShared',
          { name: promoting?.name ?? '' }
        )}
        confirmLabel={t('members.makeAdmin')}
        onClose={() => {
          setPromoting(null)
        }}
        onConfirm={() => {
          const target = promoting
          if (!target) return
          void app.members
            .setMemberRole(roomId, target.userId, 'admin', 'pointer')
            .then(report)
        }}
      />
      <ConfirmDialog
        open={transferring !== null}
        title={t('members.transferTitle', { name: transferring?.name ?? '' })}
        text={t('members.transferText', { name: transferring?.name ?? '' })}
        confirmLabel={t('members.transferConfirm')}
        onClose={() => {
          setTransferring(null)
        }}
        onConfirm={() => {
          const target = transferring
          if (!target) return
          setProblem(null)
          void app.members
            .transferOwnership(roomId, target.userId, 'pointer')
            .then(result => {
              report(result)
              return queryClient.invalidateQueries({
                queryKey: chatKeys.permissions(accountKey, roomId)
              })
            })
        }}
      />
      <ConfirmDialog
        open={removing !== null}
        title={t('members.removeTitle', { name: removing?.name ?? '' })}
        text={t('members.removeText')}
        confirmLabel={t('members.removeConfirm')}
        onClose={() => {
          setRemoving(null)
        }}
        onConfirm={() => {
          const target = removing
          if (!target) return
          void app.members
            .removeMember(roomId, target.userId, 'pointer')
            .then(result => {
              report(result)
              return result
            })
        }}
      />
    </Stack>
  )
}
