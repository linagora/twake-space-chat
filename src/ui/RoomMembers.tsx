import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type ReactElement } from 'react'

import { Forbidden, Icon, Trash } from '@linagora/twake-icons'
import {
  Alert,
  Button,
  ContactPopover,
  List,
  ListItem,
  ListItemButton,
  ListItemText,
  Typography
} from '@linagora/twake-mui'

import { userPermalink } from '@/domain/permalink'
import {
  canBanMember,
  canManageMember,
  type RoomMemberDetail
} from '@/domain/roomManagement'
import { AddRowContent } from '@/ds/AddRowContent/AddRowContent'
import { useDense } from '@/ds/Density/Density'
import { FitWidth } from '@/ds/FitWidth/FitWidth'
import { HoverRow, Reveal } from '@/ds/HoverRow/HoverRow'
import { IconAction } from '@/ds/IconAction/IconAction'
import { roomAvatarSize } from '@/ds/RoomRow/RoomRow'
import { Stack } from '@/ds/Stack/Stack'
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
import { useI18n } from './useI18n'
import { useIsMyAssistant } from './useMyBot'
import { usePerson } from './usePerson'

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
      <List dense={isDense}>
        {permissions?.canInvite ? (
          <ListItem disablePadding divider>
            <ListItemButton
              data-testid="invite-member"
              onClick={() => {
                setProblem(null)
                setIsAdding(true)
              }}
            >
              <AddRowContent label={t('members.add')} />
            </ListItemButton>
          </ListItem>
        ) : null}
        {members.map(member => (
          <ListItem key={member.userId} data-testid="member" divider>
            <HoverRow>
              <PersonAvatar
                name={member.name}
                mxcUrl={member.avatarUrl}
                size={roomAvatarSize(0, isDense)}
                isAssistant={assistant.isUser(member.userId)}
                presenceOf={member.userId}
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
              {bansEnabled &&
              permissions &&
              canBanMember(member, permissions, member.userId === userId) ? (
                <Reveal>
                  <IconAction
                    size="small"
                    label={t('members.banName', { name: member.name })}
                    data-testid="member-ban"
                    onClick={() => {
                      setBanning(member)
                    }}
                  >
                    <Icon icon={Forbidden} size={14} />
                  </IconAction>
                </Reveal>
              ) : null}
              {permissions &&
              canManageMember(member, permissions, member.userId === userId) ? (
                <Reveal>
                  <IconAction
                    size="small"
                    label={t('members.remove', { name: member.name })}
                    data-testid="member-remove"
                    onClick={() => {
                      setRemoving(member)
                    }}
                  >
                    <Icon icon={Trash} size={14} />
                  </IconAction>
                </Reveal>
              ) : null}
            </HoverRow>
          </ListItem>
        ))}
      </List>
      {bansEnabled && banned.length > 0 ? (
        <Stack data-testid="banned-members">
          <Stack paddingX={2} paddingY={1}>
            <Typography variant="subtitle2" component="h3">
              {t('members.banned')}
            </Typography>
          </Stack>
          <List dense={isDense}>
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
                    size={roomAvatarSize(0, isDense)}
                    presenceOf={member.userId}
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
        open={banning !== null}
        title={t('members.banTitle', { name: banning?.name ?? '' })}
        text={t('members.banText')}
        confirmLabel={t('members.ban')}
        onClose={() => {
          setBanning(null)
        }}
        onConfirm={() => {
          const target = banning
          if (!target) return
          void app.members
            .banMember(roomId, target.userId, 'pointer')
            .then(report)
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
