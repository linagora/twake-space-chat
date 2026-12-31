import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type ReactElement } from 'react'

import { Icon, Previous, Trash } from '@linagora/twake-icons'
import { Alert, Button, Link } from '@linagora/twake-mui'

import { isTeamsTab } from '@/app/teamsTab'
import {
  canChangeRole,
  canManageMember,
  permissionRoleOf
} from '@/domain/roomManagement'
import { IconAction } from '@/ds/IconAction/IconAction'
import { PaneHeader } from '@/ds/PaneHeader/PaneHeader'
import { PanelAction } from '@/ds/PanelCard/PanelCard'
import { Stack } from '@/ds/Stack/Stack'

import { useOwnProfile } from './AppFrame'
import { ConfirmDialog } from './ConfirmDialog'
import { ContactBookAction, useContactId } from './ContactBookAction'
import { EditOwnProfileDialog } from './EditOwnProfileDialog'
import { MemberRole } from './MemberRole'
import { PersonContact } from './PersonCard'
import { PersonHero, useBotKind } from './PersonHero'
import { ProfileTiles } from './ProfileTiles'
import { useChatApp } from './chatAppContext'
import { describeError } from './describeError'
import { EditContactDialog } from './lazyPanels'
import {
  membersQuery,
  permissionsQuery,
  personQuery,
  refreshAccount,
  roomListQuery
} from './queries'
import { roleKey } from './roleKey'
import { useI18n } from './useI18n'
import { useOwnProfileEdit } from './useOwnProfileEdit'
import { useSidePaneLevel } from './useSidePaneLevel'

export function ProfilePanel({
  roomId,
  userId,
  onClose
}: {
  roomId: string
  userId: string
  onClose: () => void
}): ReactElement {
  const level = useSidePaneLevel()
  const { t } = useI18n()
  const { app, accountKey, userId: ownUserId } = useChatApp()
  const queryClient = useQueryClient()
  const [problem, setProblem] = useState<string | null>(null)
  const [isRemoving, setIsRemoving] = useState(false)
  const [isEditing, setIsEditing] = useState(false)
  const ownEdit = useOwnProfileEdit()
  const ownProfile = useOwnProfile()
  const commonSettingsUrl = app.settings.commonSettingsUrl

  const { data: members = [] } = useQuery(membersQuery(app, accountKey, roomId))
  const { data: permissions } = useQuery(
    permissionsQuery(app, accountKey, roomId)
  )
  const { data: rooms } = useQuery(roomListQuery(app, accountKey))
  const isDirect =
    rooms?.find(entry => entry.room.id === roomId)?.room.kind === 'direct'
  const person =
    useQuery({
      ...personQuery(app, accountKey, userId),
      staleTime: 0
    }).data ?? null

  const member = members.find(candidate => candidate.userId === userId)
  const isSelf = userId === ownUserId
  const name = isSelf
    ? ownProfile.name
    : (member?.name ?? person?.displayName ?? userId)
  const canManage =
    !isSelf &&
    member !== undefined &&
    !member.isInvited &&
    permissions !== undefined &&
    canManageMember(member, permissions, isSelf)
  const avatarUrl = isSelf
    ? ownProfile.mxcUrl
    : (member?.avatarUrl ?? person?.avatarUrl ?? null)

  const isBot = member?.isBot ?? false
  const botKind = useBotKind(userId, isBot)

  const refresh = (): Promise<void> => refreshAccount(queryClient, accountKey)
  const report = (error: string | undefined): void => {
    setProblem(t('chat.actionFailed', { reason: describeError(t, error) }))
  }

  const contactId = useContactId(userId)

  return (
    <Stack data-testid="profile-panel">
      <PaneHeader
        level={level}
        focusKey={userId}
        title={t('info.title.contact')}
        navigation={
          <IconAction
            label={t('common.close')}
            data-testid="profile-close"
            onClick={onClose}
          >
            <Icon icon={Previous} />
          </IconAction>
        }
        actions={
          isSelf ? (
            ownEdit ? (
              <Button
                size="small"
                data-testid="profile-edit-self"
                onClick={() => {
                  setIsEditing(true)
                }}
              >
                {t('info.edit')}
              </Button>
            ) : commonSettingsUrl ? (
              <Link
                href={commonSettingsUrl}
                target="_blank"
                rel="noreferrer noopener"
                data-testid="profile-edit-self"
              >
                {t(isTeamsTab() ? 'profileSettings.editInTwake' : 'info.edit')}
              </Link>
            ) : null
          ) : contactId && app.contacts.updateContact ? (
            <Button
              size="small"
              data-testid="profile-edit"
              onClick={() => {
                setIsEditing(true)
              }}
            >
              {t('info.edit')}
            </Button>
          ) : null
        }
      />
      {isEditing && isSelf && ownEdit ? (
        <EditOwnProfileDialog
          editable={ownEdit}
          onClose={() => {
            setIsEditing(false)
          }}
        />
      ) : null}
      {isEditing && !isSelf && contactId ? (
        <EditContactDialog
          userId={userId}
          contactId={contactId}
          name={name}
          onClose={() => {
            setIsEditing(false)
          }}
        />
      ) : null}
      <PersonHero
        userId={userId}
        name={name}
        avatarUrl={avatarUrl}
        isBot={isBot}
        component={level === 1 ? 'h2' : 'h3'}
        note={botKind === 'bot' ? t('profile.botNote') : undefined}
      />
      {isSelf ? null : (
        <ProfileTiles
          userId={userId}
          isDirect={isDirect}
          botKind={botKind}
          onFailed={report}
        />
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
      <PersonContact
        userId={userId}
        name={name}
        person={person}
        paddingY={2}
        isSelf={isSelf}
        isVerifiable
        blockTestId="profile-ignore"
        onFailed={setProblem}
        contactAction={
          <ContactBookAction userId={userId} name={name} onFailed={report} />
        }
        extraSections={
          member && !isDirect
            ? [
                {
                  title: t('profile.role'),
                  isInline: true,
                  content:
                    permissions &&
                    canChangeRole(member, permissions, isSelf) ? (
                      <MemberRole
                        roomId={roomId}
                        member={member}
                        members={members}
                        permissions={permissions}
                        onFailed={setProblem}
                      />
                    ) : (
                      t(
                        roleKey(
                          member,
                          permissions
                            ? permissionRoleOf(member, permissions)
                            : member.role
                        )
                      )
                    )
                }
              ]
            : []
        }
      >
        {canManage ? (
          <PanelAction
            data-testid="profile-remove"
            isDanger
            icon={<Icon icon={Trash} />}
            label={t('members.remove', { name })}
            onClick={() => {
              setIsRemoving(true)
            }}
          />
        ) : null}
      </PersonContact>
      {canManage ? (
        <>
          <ConfirmDialog
            data-testid="remove-member-confirm"
            open={isRemoving}
            title={t('members.removeTitle', { name })}
            text={t('members.removeText')}
            confirmLabel={t('members.removeConfirm')}
            onClose={() => {
              setIsRemoving(false)
            }}
            onConfirm={() => {
              setIsRemoving(false)
              void app.members
                .removeMember(roomId, userId, 'pointer')
                .then(result => {
                  if (result.ok) {
                    void refresh()
                    onClose()
                  } else report(result.error)
                  return result
                })
            }}
          />
        </>
      ) : null}
    </Stack>
  )
}
