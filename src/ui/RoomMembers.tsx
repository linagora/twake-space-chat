import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type ReactElement } from 'react'

import { Cross, Icon } from '@linagora/twake-icons'
import {
  Alert,
  Chip,
  ContactPopover,
  List,
  ListItem,
  ListItemText
} from '@linagora/twake-mui'

import { userPermalink } from '@/domain/permalink'
import { type RoomMemberDetail } from '@/domain/roomManagement'
import { IconAction } from '@/ds/IconAction/IconAction'
import { SectionTitle } from '@/ds/SectionTitle/SectionTitle'
import { Stack } from '@/ds/Stack/Stack'

import { ConfirmDialog } from './ConfirmDialog'
import { PeoplePicker } from './PeoplePicker'
import { PersonAvatar } from './PersonAvatar'
import { useChatApp } from './chatAppContext'
import { describeError } from './describeError'
import { useI18n } from './useI18n'
import { useIsMyAssistant } from './useMyBot'

/** Shown at most: a large channel lists its first members. */
// ponytail: a « show all » with paging when channels of thousands appear
const SHOWN_MEMBERS = 50

function MemberName({ member }: { member: RoomMemberDetail }): ReactElement {
  const { app, accountKey } = useChatApp()
  // The person card needs an e-mail: ToM knows it, Matrix does not
  const { data: person } = useQuery({
    queryKey: ['person', accountKey, member.userId],
    enabled: app.fetchPerson !== null,
    staleTime: Infinity,
    queryFn: () => app.fetchPerson?.(member.userId) ?? null
  })
  const email = person?.emails[0]
  const text = (
    <ListItemText
      primary={member.name}
      slotProps={{ primary: { variant: 'body2', noWrap: true } }}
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

/** The members of a room with their roles; invite and remove by rights. */
export function RoomMembers({ roomId }: { roomId: string }): ReactElement {
  const assistant = useIsMyAssistant()
  const { t } = useI18n()
  const { app, accountKey, userId } = useChatApp()
  const queryClient = useQueryClient()
  const [removing, setRemoving] = useState<RoomMemberDetail | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const { data: members = [] } = useQuery({
    queryKey: ['roomMembers', accountKey, roomId],
    queryFn: () => app.fetchMembers(roomId)
  })
  const { data: permissions } = useQuery({
    queryKey: ['permissions', accountKey, roomId],
    queryFn: () => app.fetchPermissions(roomId)
  })
  const refresh = (): void => {
    void queryClient.invalidateQueries({
      queryKey: ['roomMembers', accountKey, roomId]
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
      <SectionTitle>
        {t('members.title', { smart_count: members.length })}
      </SectionTitle>
      {permissions?.canInvite ? (
        <Stack paddingX={2} paddingY={1}>
          <PeoplePicker
            label={t('members.invite')}
            data-testid="invite-member"
            onPick={person => {
              if (!person) return
              setProblem(null)
              void app
                .inviteMember(roomId, person.userId, 'pointer')
                .then(result => {
                  report(result)
                  return result
                })
            }}
          />
        </Stack>
      ) : null}
      {problem ? (
        <Alert severity="error" role="alert">
          {problem}
        </Alert>
      ) : null}
      <List dense>
        {members.slice(0, SHOWN_MEMBERS).map(member => (
          <ListItem
            key={member.userId}
            data-testid="member"
            secondaryAction={
              permissions?.canRemove &&
              member.userId !== userId &&
              member.powerLevel < permissions.ownPowerLevel ? (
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
            <Stack direction="row" align="center" gap={1} grow>
              <PersonAvatar
                name={member.name}
                mxcUrl={member.avatarUrl}
                size={28}
                isAssistant={assistant.isUser(member.userId)}
              />
              <MemberName member={member} />
              {member.role === 'member' && !member.isInvited ? null : (
                <Chip
                  size="small"
                  label={
                    member.isInvited
                      ? t('members.invited')
                      : t(`members.role.${member.role}`)
                  }
                />
              )}
            </Stack>
          </ListItem>
        ))}
      </List>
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
