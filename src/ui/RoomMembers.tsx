import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type ReactElement } from 'react'

import { Cross, Icon, PersonAdd } from '@linagora/twake-icons'
import {
  Alert,
  ContactPopover,
  List,
  ListItem,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Typography
} from '@linagora/twake-mui'

import { userPermalink } from '@/domain/permalink'
import { canManageMember, type RoomMemberDetail } from '@/domain/roomManagement'
import { IconAction } from '@/ds/IconAction/IconAction'
import { Stack } from '@/ds/Stack/Stack'

import { AddMembersDialog } from './AddMembersDialog'
import { ConfirmDialog } from './ConfirmDialog'
import { PersonAvatar } from './PersonAvatar'
import { useChatApp } from './chatAppContext'
import { describeError } from './describeError'
import { chatKeys, membersQuery, permissionsQuery } from './queries'
import { useI18n } from './useI18n'
import { useIsMyAssistant } from './useMyBot'
import { usePerson } from './usePerson'

/** Shown at most: a large channel lists its first members. */
// ponytail: a « show all » with paging when channels of thousands appear
const SHOWN_MEMBERS = 50

function MemberName({ member }: { member: RoomMemberDetail }): ReactElement {
  // The person card needs an e-mail: ToM knows it, Matrix does not
  const person = usePerson(member.userId)
  const email = person?.emails[0]
  const text = (
    <ListItemText
      primary={member.name}
      secondary={member.userId}
      slotProps={{
        primary: { variant: 'body1', noWrap: true },
        secondary: { noWrap: true }
      }}
    />
  )
  return email ? (
    <ContactPopover name={member.name} email={email}>
      <ContactPopover.Actions>
        <ContactPopover.EmailAction url={`mailto:${email}`} />
        <ContactPopover.ChatAction url={userPermalink(member.userId)} />
      </ContactPopover.Actions>
      {text}
    </ContactPopover>
  ) : (
    text
  )
}

/**
 * The members of a room, as the Flutter Twake Chat: « Add members » first,
 * then each one with their Matrix id and role; remove by rights.
 */
export function RoomMembers({ roomId }: { roomId: string }): ReactElement {
  const assistant = useIsMyAssistant()
  const { t } = useI18n()
  const { app, accountKey, userId } = useChatApp()
  const queryClient = useQueryClient()
  const [removing, setRemoving] = useState<RoomMemberDetail | null>(null)
  const [isAdding, setIsAdding] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const { data: members = [] } = useQuery(membersQuery(app, accountKey, roomId))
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
        {members.slice(0, SHOWN_MEMBERS).map(member => (
          <ListItem
            key={member.userId}
            data-testid="member"
            divider
            secondaryAction={
              permissions &&
              canManageMember(member, permissions, member.userId === userId) ? (
                <IconAction
                  size="small"
                  label={t('members.remove', { name: member.name })}
                  onClick={() => {
                    setRemoving(member)
                  }}
                >
                  <Icon icon={Cross} size={14} />
                </IconAction>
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
              {member.role === 'member' && !member.isInvited ? null : (
                <Typography variant="body2" color="text.secondary">
                  {member.isInvited
                    ? t('members.invited')
                    : t(`members.role.${member.role}`)}
                </Typography>
              )}
            </Stack>
          </ListItem>
        ))}
      </List>
      {isAdding ? (
        <AddMembersDialog
          roomId={roomId}
          memberIds={new Set(members.map(member => member.userId))}
          onClose={() => {
            setIsAdding(false)
          }}
          onInvited={refresh}
        />
      ) : null}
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
          void app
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
