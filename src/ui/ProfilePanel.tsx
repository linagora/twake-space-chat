import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type ReactElement } from 'react'
import { useNavigate, useSearchParams } from 'react-router'

import { Icon, Previous, Trash } from '@linagora/twake-icons'
import { Alert, Button, Link } from '@linagora/twake-mui'

import { canChangeRole, canManageMember } from '@/domain/roomManagement'
import { IconAction } from '@/ds/IconAction/IconAction'
import { PaneHeader } from '@/ds/PaneHeader/PaneHeader'
import { PanelAction } from '@/ds/PanelCard/PanelCard'
import { Stack } from '@/ds/Stack/Stack'

import { useOwnProfile } from './AppFrame'
import { ConfirmDialog } from './ConfirmDialog'
import { ContactBookAction, useContactId } from './ContactBookAction'
import { EditContactDialog } from './EditContactDialog'
import { EditOwnProfileDialog } from './EditOwnProfileDialog'
import { MemberRole } from './MemberRole'
import { ContactTiles, PersonContact, type ContactTile } from './PersonCard'
import { PersonHero } from './PersonHero'
import { useChatApp } from './chatAppContext'
import { describeError } from './describeError'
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

/** Where Message, Video and Search land in the direct conversation. */
const DIRECT_QUERY = {
  message: '',
  video: '?call=start',
  search: '?search=1'
} as const satisfies Record<ContactTile, string>

/**
 * A person, opened from a message (author or mention), in the side pane in
 * place of the room info, as a thread is (DECISION.md D3).
 */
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
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [problem, setProblem] = useState<string | null>(null)
  const [isRemoving, setIsRemoving] = useState(false)
  const [isEditing, setIsEditing] = useState(false)
  const ownEdit = useOwnProfileEdit()
  const ownProfile = useOwnProfile()
  const commonSettingsUrl = app.settings.commonSettingsUrl
  const [, setSearchParams] = useSearchParams()

  const { data: members = [] } = useQuery(membersQuery(app, accountKey, roomId))
  const { data: permissions } = useQuery(
    permissionsQuery(app, accountKey, roomId)
  )
  const { data: rooms } = useQuery(roomListQuery(app, accountKey))
  // In a direct room, the user is already writing to that person
  const isDirect =
    rooms?.find(entry => entry.room.id === roomId)?.room.kind === 'direct'
  // ToM knows the e-mail and the phone; Matrix does not
  // Read again each time the profile opens: the person may have shared the
  // e-mail and phone since (nothing announces it)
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
  // Only on someone below the user: Matrix refuses the rest anyway
  const canManage =
    !isSelf &&
    member !== undefined &&
    !member.isInvited &&
    permissions !== undefined &&
    canManageMember(member, permissions, isSelf)
  const avatarUrl = isSelf
    ? ownProfile.mxcUrl
    : (member?.avatarUrl ?? person?.avatarUrl ?? null)

  const refresh = (): Promise<void> => refreshAccount(queryClient, accountKey)
  const report = (error: string | undefined): void => {
    setProblem(t('chat.actionFailed', { reason: describeError(t, error) }))
  }

  // Message, Video and Search open the direct conversation with the person:
  // Video on the screen before the call (`?call=start`), Search on the
  // search of its info (`?search=1`)
  const openDirect = useMutation({
    mutationFn: (_tile: ContactTile) =>
      app.rooms.startDirectChat(userId, 'pointer'),
    onSuccess: (result, tile) => {
      if (result.ok) {
        void navigate(
          `/rooms/${encodeURIComponent(result.roomId)}${DIRECT_QUERY[tile]}`
        )
      } else report(result.error)
    }
  })
  // In a direct room the call and the search are those of this room
  const stayHere = (key: string, value: string): void => {
    setSearchParams(
      params => {
        params.set(key, value)
        return params
      },
      { replace: true }
    )
  }
  // Absent without ToM: a person of the address book is renamed there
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
          // One's own is edited here where the server allows (D239), else it
          // goes to the common settings of Twake; another person is renamed
          // in the address book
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
                {t('info.edit')}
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
        isBot={member?.isBot ?? false}
        component={level === 1 ? 'h2' : 'h3'}
      />
      {isSelf ? null : (
        // The tiles of a person are those of the info of a direct room,
        // everywhere (D188, D355), without More: « Add to contacts » is in
        // the card. In a direct room, the user already writes to that
        // person: no Message tile (D197)
        <ContactTiles
          idPrefix="profile"
          pendingTile={openDirect.isPending ? openDirect.variables : undefined}
          onMessage={
            isDirect
              ? undefined
              : () => {
                  openDirect.mutate('message')
                }
          }
          onVideo={() => {
            if (isDirect) stayHere('call', 'start')
            else openDirect.mutate('video')
          }}
          onSearch={() => {
            if (isDirect) stayHere('search', '1')
            else openDirect.mutate('search')
          }}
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
          // None in a direct room: two people, no role to tell (D355). A
          // menu where the user may change it (as in « Permissions »)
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
                      t(roleKey(member))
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
