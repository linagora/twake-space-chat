import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type ReactElement } from 'react'
import { useNavigate } from 'react-router'

import { Chat, Cross, Email, Icon, Trash } from '@linagora/twake-icons'
import {
  Alert,
  Button,
  MenuItem,
  TextField,
  Typography
} from '@linagora/twake-mui'

import { type MemberRole } from '@/domain/roomManagement'
import { IconAction } from '@/ds/IconAction/IconAction'
import { BotBadge } from '@/ds/MessageBubble/MessageBubble'
import { PanelCard } from '@/ds/PanelCard/PanelCard'
import { PanelTile } from '@/ds/PanelTile/PanelTile'
import { Stack } from '@/ds/Stack/Stack'

import { ConfirmDialog } from './ConfirmDialog'
import { PersonAvatar } from './PersonAvatar'
import { useChatApp } from './chatAppContext'
import { describeError } from './describeError'
import { useI18n } from './useI18n'
import { useMyBot, useIsMyAssistant } from './useMyBot'
import { useSidePaneLevel } from './useSidePaneLevel'
import { useStatus } from './useStatus'

const ROLES: readonly MemberRole[] = ['member', 'moderator', 'admin']

/**
 * A person, opened from a message (author or mention), in the side pane in
 * place of the room info, as a thread is (DECISION.md D3).
 */
export function ProfilePanel({
  roomId,
  userId,
  onClose,
  onMention
}: {
  roomId: string
  userId: string
  onClose: () => void
  /** Puts the name of the person in the composer, as a mention. */
  onMention: (person: { userId: string; name: string }) => void
}): ReactElement {
  const assistant = useIsMyAssistant()
  const level = useSidePaneLevel()
  const { t } = useI18n()
  const { app, accountKey, userId: ownUserId, twakeMailUrl } = useChatApp()
  const myBot = useMyBot()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [problem, setProblem] = useState<string | null>(null)
  const [isRemoving, setIsRemoving] = useState(false)

  const { data: members = [] } = useQuery({
    queryKey: ['roomMembers', accountKey, roomId],
    queryFn: () => app.fetchMembers(roomId)
  })
  // The members as the composer knows them: which ones are bots
  const { data: roomMembers = [] } = useQuery({
    queryKey: ['members', accountKey, roomId],
    queryFn: () => app.fetchRoomMembers(roomId)
  })
  const { data: permissions } = useQuery({
    queryKey: ['permissions', accountKey, roomId],
    queryFn: () => app.fetchPermissions(roomId)
  })
  // ToM knows the e-mail and the phone; Matrix does not
  const { data: person } = useQuery({
    queryKey: ['person', accountKey, userId],
    enabled: app.fetchPerson !== null,
    staleTime: Infinity,
    queryFn: () => app.fetchPerson?.(userId) ?? null
  })
  const { data: needsApproval = false } = useQuery({
    queryKey: ['identity', accountKey, userId],
    queryFn: () => app.fetchIdentityNeedsApproval(userId)
  })

  const status = useStatus(userId)
  const email = person?.emails[0]

  const member = members.find(candidate => candidate.userId === userId)
  const name = member?.name ?? person?.displayName ?? userId
  const isBot = roomMembers.some(
    candidate => candidate.userId === userId && candidate.isBot
  )
  const isSelf = userId === ownUserId
  // Only on someone below the user: Matrix refuses the rest anyway
  const canManage =
    !isSelf &&
    member !== undefined &&
    !member.isInvited &&
    permissions !== undefined &&
    permissions.canRemove &&
    member.powerLevel < permissions.ownPowerLevel

  const refresh = (): Promise<void> =>
    queryClient.invalidateQueries({
      predicate: query => query.queryKey[1] === accountKey
    })
  const report = (error: string | undefined): void => {
    setProblem(t('chat.actionFailed', { reason: describeError(t, error) }))
  }

  const message = useMutation({
    mutationFn: () => app.startDirectChat(userId, 'pointer'),
    onSuccess: result => {
      if (result.ok) {
        void navigate(`/rooms/${encodeURIComponent(result.roomId)}`)
      } else report(result.error)
    }
  })
  const changeRole = useMutation({
    mutationFn: (role: MemberRole) =>
      app.setMemberRole(roomId, userId, role, 'pointer'),
    onSuccess: result => {
      if (result.ok) void refresh()
      else report(result.error)
    }
  })
  const { data: ignoredUsers = [] } = useQuery({
    queryKey: ['ignoredUsers', accountKey],
    queryFn: () => app.fetchIgnoredUsers()
  })
  const isIgnored = ignoredUsers.includes(userId)
  const [isIgnoring, setIsIgnoring] = useState(false)
  const ignore = useMutation({
    mutationFn: (next: boolean) => app.ignorePerson(userId, next, 'pointer'),
    onSuccess: result => {
      if (result.ok) void refresh()
      else report(result.error)
    }
  })
  const approve = useMutation({
    mutationFn: () => app.approveIdentity(userId, 'pointer'),
    onSuccess: () => refresh()
  })

  return (
    <Stack data-testid="profile-panel">
      <Stack direction="row" justify="end" paddingX={1} paddingY={1}>
        <IconAction label={t('common.close')} onClick={onClose}>
          <Icon icon={Cross} />
        </IconAction>
      </Stack>
      <Stack
        align="center"
        gap={1}
        paddingX={2}
        paddingY={2}
        textAlign="center"
      >
        <PersonAvatar
          name={name}
          mxcUrl={member?.avatarUrl ?? person?.avatarUrl ?? null}
          size={112}
          isAssistant={assistant.isUser(userId)}
        />
        <Typography variant="h4" component={level === 1 ? 'h1' : 'h2'}>
          {name}
          {isBot ? <BotBadge label={t('profile.bot')} /> : null}
          {myBot?.userId === userId ? (
            <span data-testid="verified-by-twake">
              <BotBadge label={t('assistant.verifiedByTwake')} />
            </span>
          ) : null}
        </Typography>
        <Typography variant="body2" color="text.secondary">
          {userId}
        </Typography>
        {status ? (
          <Typography variant="body2" data-testid="profile-status">
            {status}
          </Typography>
        ) : null}
      </Stack>
      {needsApproval ? (
        <Stack paddingX={2} paddingY={1}>
          <Alert
            severity="warning"
            action={
              <Button
                size="small"
                onClick={() => {
                  approve.mutate()
                }}
              >
                {t('profile.approve')}
              </Button>
            }
          >
            {t('profile.identityChanged', { name })}
          </Alert>
        </Stack>
      ) : null}
      {isSelf ? null : (
        <Stack direction="row" gap={1} paddingX={2}>
          <PanelTile
            data-testid="profile-message"
            icon={<Icon icon={Chat} />}
            label={t('profile.message')}
            disabled={message.isPending}
            onClick={() => {
              message.mutate()
            }}
          />
          {email ? (
            <PanelTile
              data-testid="profile-email"
              icon={<Icon icon={Email} />}
              label={t('profile.sendEmail')}
              onClick={() => {
                app.trackUiAction({
                  name: 'profile_email_opened',
                  hasTwakeMail:
                    twakeMailUrl !== null && twakeMailUrl !== undefined,
                  input: 'pointer'
                })
                // A new message in Twake Mail, in a new tab (ADR 0036 of
                // tmail-flutter); without it, the mail app of the device
                const mailto = `mailto:${email}`
                window.open(
                  twakeMailUrl
                    ? `${twakeMailUrl}/mailto/?uri=${encodeURIComponent(mailto)}`
                    : mailto,
                  '_blank',
                  'noopener'
                )
              }}
            />
          ) : null}
          <PanelTile
            data-testid="profile-mention"
            icon={<Typography component="span">@</Typography>}
            label={t('profile.mention')}
            onClick={() => {
              onMention({ userId, name })
            }}
          />
        </Stack>
      )}
      {problem ? (
        <Stack paddingX={2} paddingY={1}>
          <Alert
            severity="error"
            role="alert"
            onClose={() => {
              setProblem(null)
            }}
          >
            {problem}
          </Alert>
        </Stack>
      ) : null}
      <Stack paddingY={2}>
        <PanelCard
          sections={[
            ...(email ? [{ title: t('profile.email'), content: email }] : []),
            ...(person?.phones[0]
              ? [{ title: t('profile.phone'), content: person.phones[0] }]
              : []),
            ...(member && !canManage
              ? [
                  {
                    title: t('profile.role'),
                    content: t(`members.role.${member.role}`)
                  }
                ]
              : [])
          ]}
        />
      </Stack>
      {canManage ? (
        <Stack paddingX={2} gap={2}>
          <TextField
            select
            size="small"
            label={t('profile.role')}
            value={member.role}
            disabled={changeRole.isPending}
            slotProps={{ htmlInput: { 'data-testid': 'profile-role' } }}
            onChange={event => {
              changeRole.mutate(event.target.value as MemberRole)
            }}
          >
            {ROLES.map(role => (
              <MenuItem key={role} value={role}>
                {t(`members.role.${role}`)}
              </MenuItem>
            ))}
          </TextField>
          <Button
            color="error"
            startIcon={<Icon icon={Trash} />}
            onClick={() => {
              setIsRemoving(true)
            }}
          >
            {t('members.remove', { name })}
          </Button>
          <ConfirmDialog
            open={isRemoving}
            title={t('members.removeTitle', { name })}
            text={t('members.removeText')}
            confirmLabel={t('members.removeConfirm')}
            onClose={() => {
              setIsRemoving(false)
            }}
            onConfirm={() => {
              setIsRemoving(false)
              void app.removeMember(roomId, userId, 'pointer').then(result => {
                if (result.ok) {
                  void refresh()
                  onClose()
                } else report(result.error)
                return result
              })
            }}
          />
        </Stack>
      ) : null}
      {isSelf ? null : (
        <Stack paddingX={2} paddingY={2}>
          <Button
            color={isIgnored ? 'primary' : 'error'}
            data-testid="profile-ignore"
            disabled={ignore.isPending}
            onClick={() => {
              if (isIgnored) ignore.mutate(false)
              else setIsIgnoring(true)
            }}
          >
            {isIgnored ? t('profile.unignore') : t('profile.ignore')}
          </Button>
          <ConfirmDialog
            open={isIgnoring}
            title={t('profile.ignoreTitle', { name })}
            text={t('profile.ignoreText')}
            confirmLabel={t('profile.ignore')}
            onClose={() => {
              setIsIgnoring(false)
            }}
            onConfirm={() => {
              setIsIgnoring(false)
              ignore.mutate(true)
            }}
          />
        </Stack>
      )}
    </Stack>
  )
}
