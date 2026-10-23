import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type ReactElement } from 'react'
import { useNavigate, useSearchParams } from 'react-router'

import {
  Account,
  AssignAdmin,
  AssignModerator,
  Icon,
  Email,
  Magnifier,
  PersonAdd,
  Previous,
  Trash
} from '@linagora/twake-icons'
import {
  Alert,
  Button,
  Link,
  ListItemIcon,
  ListItemText,
  Menu,
  MenuItem,
  Snackbar,
  TextField,
  Typography
} from '@linagora/twake-mui'

import {
  canChangeRole,
  canManageMember,
  levelOfRole,
  type MemberRole
} from '@/domain/roomManagement'
import { MAX_NAME_LENGTH } from '@/domain/text'
import { HeroPhoto, PhotoButton } from '@/ds/HeroPhoto/HeroPhoto'
import { IconAction } from '@/ds/IconAction/IconAction'
import { BotBadge } from '@/ds/MessageBubble/MessageBubble'
import { PaneHeader } from '@/ds/PaneHeader/PaneHeader'
import { PanelAction } from '@/ds/PanelCard/PanelCard'
import { PanelHero } from '@/ds/PanelHero/PanelHero'
import { PanelTile, PanelTiles } from '@/ds/PanelTile/PanelTile'
import { Stack } from '@/ds/Stack/Stack'
import { ChatBubble, MoreVert, Videocam } from '@/ds/icons'

import { useOwnProfile } from './AppFrame'
import { BlockAction } from './BlockAction'
import { ConfirmDialog } from './ConfirmDialog'
import { ContactCard } from './ContactCard'
import { ShareContactAction, SharedChats } from './ContactExtras'
import { EditContactDialog } from './EditContactDialog'
import { EditOwnProfileDialog } from './EditOwnProfileDialog'
import { useComposeMail } from './MailCompose'
import { PersonAvatar } from './PersonAvatar'
import { useChatApp } from './chatAppContext'
import { describeError } from './describeError'
import {
  addressBookQuery,
  membersQuery,
  permissionsQuery,
  personQuery,
  refreshAccount,
  roomListQuery
} from './queries'
import { useI18n } from './useI18n'
import { useMediaUrl } from './useMediaUrl'
import { useMyBot, useIsMyAssistant } from './useMyBot'
import { useOwnProfileEdit } from './useOwnProfileEdit'
import { useSidePaneLevel } from './useSidePaneLevel'
import { usePresenceText, useStatus } from './useStatus'

const ROLES: readonly MemberRole[] = ['member', 'moderator', 'admin']

const ROLE_ICONS = {
  admin: AssignAdmin,
  moderator: AssignModerator,
  member: Account
} as const satisfies Record<MemberRole, unknown>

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
  const { app, accountKey, userId: ownUserId } = useChatApp()
  const composeMail = useComposeMail()
  const myBot = useMyBot()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [problem, setProblem] = useState<string | null>(null)
  const [isContactAdded, setIsContactAdded] = useState(false)
  const [isRemoving, setIsRemoving] = useState(false)
  const [isEditing, setIsEditing] = useState(false)
  const [isPhotoLarge, setIsPhotoLarge] = useState(false)
  const ownEdit = useOwnProfileEdit()
  const ownProfile = useOwnProfile()
  const commonSettingsUrl = app.settings.commonSettingsUrl
  const [moreMenu, setMoreMenu] = useState<HTMLElement | null>(null)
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
  const status = useStatus(userId)
  const presenceText = usePresenceText(userId)
  const email = person?.emails[0]

  const member = members.find(candidate => candidate.userId === userId)
  const isSelf = userId === ownUserId
  const name = isSelf
    ? ownProfile.name
    : (member?.name ?? person?.displayName ?? userId)
  // The listener of the suggestions is a bot to the eye, though no command says so (D74)
  const isBot =
    (member?.isBot ?? false) || userId === app.rooms.channelSuggestions?.userId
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
  // A press on the picture shows it across the pane, as in the room info
  const largePhoto = useMediaUrl(isPhotoLarge ? avatarUrl : null, 640)
  const canSetRole =
    member !== undefined &&
    permissions !== undefined &&
    canChangeRole(member, permissions, isSelf)

  const refresh = (): Promise<void> => refreshAccount(queryClient, accountKey)
  const report = (error: string | undefined): void => {
    setProblem(t('chat.actionFailed', { reason: describeError(t, error) }))
  }

  const message = useMutation({
    mutationFn: () => app.rooms.startDirectChat(userId, 'pointer'),
    onSuccess: result => {
      if (result.ok) {
        void navigate(`/rooms/${encodeURIComponent(result.roomId)}`)
      } else report(result.error)
    }
  })
  // Search looks in the direct conversation with the person: the info of
  // that room opens on its search (`?search=1`, as `?call=start`)
  const search = useMutation({
    mutationFn: () => app.rooms.startDirectChat(userId, 'pointer'),
    onSuccess: result => {
      if (result.ok) {
        void navigate(`/rooms/${encodeURIComponent(result.roomId)}?search=1`)
      } else report(result.error)
    }
  })
  const video = useMutation({
    mutationFn: () => app.rooms.startDirectChat(userId, 'pointer'),
    onSuccess: result => {
      if (result.ok) {
        void navigate(`/rooms/${encodeURIComponent(result.roomId)}?call=start`)
      } else report(result.error)
    }
  })
  const changeRole = useMutation({
    mutationFn: (role: MemberRole) =>
      app.members.setMemberRole(roomId, userId, role, 'pointer'),
    onSuccess: result => {
      if (result.ok) void refresh()
      else report(result.error)
    }
  })
  // Absent without ToM. The people of the organisation are listed but not
  // the user's own: they can be added, and removed once added
  const { data: addressBook = [] } = useQuery(addressBookQuery(app, accountKey))
  const contactId = addressBook.find(
    contact => contact.userId === userId
  )?.contactId
  const changeContact = useMutation({
    mutationFn: () =>
      contactId
        ? (app.contacts.removeContact?.(contactId, 'pointer') ??
          Promise.resolve(null))
        : (app.contacts.addContact?.(
            // Their Matrix name may be longer than a name typed here (D351)
            { userId, displayName: name.trim().slice(0, MAX_NAME_LENGTH) },
            'pointer'
          ) ?? Promise.resolve(null)),
    onSuccess: result => {
      if (result?.ok === false) report(result.error)
      else {
        // Said aloud: the row of the menu alone changes otherwise
        if (result && contactId === undefined) setIsContactAdded(true)
        void queryClient.invalidateQueries({
          queryKey: addressBookQuery(app, accountKey).queryKey
        })
      }
    }
  })

  return (
    <Stack data-testid="profile-panel">
      <PaneHeader
        level={level}
        focusKey={userId}
        title={t('info.title.contact')}
        navigation={
          <IconAction label={t('common.close')} onClick={onClose}>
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
      {isPhotoLarge && largePhoto ? (
        // HeroPhoto climbs 24 px up to the header: give them back
        <Stack paddingY={3}>
          <HeroPhoto
            src={largePhoto}
            label={t('info.photoSmall')}
            onClick={() => {
              setIsPhotoLarge(false)
            }}
          >
            <Typography
              variant="h4"
              component={level === 1 ? 'h2' : 'h3'}
              color="inherit"
            >
              {name}
            </Typography>
          </HeroPhoto>
        </Stack>
      ) : (
        <PanelHero
          paddingY={2}
          avatar={
            avatarUrl && !assistant.isUser(userId) ? (
              <PhotoButton
                label={t('info.photoLarge')}
                onClick={() => {
                  setIsPhotoLarge(true)
                }}
              >
                <PersonAvatar
                  name={name}
                  mxcUrl={avatarUrl}
                  size={112}
                  inButton
                />
              </PhotoButton>
            ) : (
              <PersonAvatar
                name={name}
                mxcUrl={avatarUrl}
                size={112}
                isAssistant={assistant.isUser(userId)}
              />
            )
          }
        >
          <Typography variant="h4" component={level === 1 ? 'h2' : 'h3'}>
            {name}
            {isBot ? <BotBadge label={t('profile.bot')} /> : null}
            {myBot?.userId === userId ? (
              <span data-testid="verified-by-twake">
                <BotBadge label={t('assistant.verifiedByTwake')} />
              </span>
            ) : null}
          </Typography>
          {status ? (
            <Typography variant="body2" data-testid="profile-status">
              {status}
            </Typography>
          ) : null}
          {presenceText ? (
            <Typography
              variant="body2"
              color="text.secondary"
              data-testid="profile-presence"
            >
              {presenceText}
            </Typography>
          ) : null}
        </PanelHero>
      )}
      {isSelf ? null : (
        <PanelTiles>
          {/* The tiles of a person are those of the info of a direct room,
              everywhere: Message / Video / Search / More (D188, Dxxx). In a
              direct room, the user already writes to that person: no
              Message tile, no Mention in More (D197) */}
          {isDirect ? null : (
            <PanelTile
              data-testid="profile-message"
              icon={<Icon icon={ChatBubble} />}
              label={t('info.message')}
              disabled={message.isPending}
              onClick={() => {
                message.mutate()
              }}
            />
          )}
          <PanelTile
            data-testid="profile-video"
            icon={<Icon icon={Videocam} />}
            label={t('info.video')}
            disabled={video.isPending}
            onClick={() => {
              if (!isDirect) {
                video.mutate()
                return
              }
              setSearchParams(
                params => {
                  params.set('call', 'start')
                  return params
                },
                { replace: true }
              )
            }}
          />
          <PanelTile
            data-testid="profile-search"
            icon={<Icon icon={Magnifier} />}
            label={t('info.search')}
            disabled={search.isPending}
            onClick={() => {
              if (!isDirect) {
                search.mutate()
                return
              }
              setSearchParams(
                params => {
                  params.set('search', '1')
                  return params
                },
                { replace: true }
              )
            }}
          />
          <PanelTile
            data-testid="profile-more"
            icon={<Icon icon={MoreVert} />}
            label={t('info.moreTile')}
            hasMenu
            disabled={isDirect && !app.contacts.addContact && !email}
            onClick={setMoreMenu}
          />
        </PanelTiles>
      )}
      <Menu
        anchorEl={moreMenu}
        open={moreMenu !== null}
        onClose={() => {
          setMoreMenu(null)
        }}
      >
        {isDirect ? null : (
          <MenuItem
            data-testid="profile-mention"
            onClick={() => {
              setMoreMenu(null)
              onMention({ userId, name })
            }}
          >
            <ListItemIcon>
              <Typography component="span" aria-hidden>
                @
              </Typography>
            </ListItemIcon>
            <ListItemText primary={t('profile.mention')} />
          </MenuItem>
        )}
        {email ? (
          <MenuItem
            data-testid="profile-email"
            onClick={() => {
              setMoreMenu(null)
              composeMail(email)
            }}
          >
            <ListItemIcon>
              <Icon icon={Email} />
            </ListItemIcon>
            <ListItemText primary={t('profile.sendEmail')} />
          </MenuItem>
        ) : null}
        {app.contacts.addContact ? (
          <MenuItem
            data-testid="profile-contact"
            disabled={changeContact.isPending}
            onClick={() => {
              setMoreMenu(null)
              changeContact.mutate()
            }}
          >
            <ListItemIcon>
              <Icon icon={contactId ? Trash : PersonAdd} />
            </ListItemIcon>
            <ListItemText
              primary={
                contactId ? t('profile.removeContact') : t('profile.addContact')
              }
            />
          </MenuItem>
        ) : null}
      </Menu>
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
        <ContactCard
          userId={userId}
          person={person}
          extraSections={
            member && !canSetRole
              ? [
                  {
                    title: t('profile.role'),
                    content: t(`members.role.${member.role}`)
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
          {isSelf ? null : <ShareContactAction userId={userId} name={name} />}
          {isSelf ? null : (
            <BlockAction
              data-testid="profile-ignore"
              userId={userId}
              name={name}
              onFailed={setProblem}
            />
          )}
        </ContactCard>
      </Stack>
      {isSelf ? null : <SharedChats userId={userId} />}
      {canSetRole ? (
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
              <MenuItem
                key={role}
                value={role}
                disabled={levelOfRole(role) > permissions.ownPowerLevel}
              >
                <ListItemIcon>
                  <Icon icon={ROLE_ICONS[role]} />
                </ListItemIcon>
                {t(`members.role.${role}`)}
              </MenuItem>
            ))}
          </TextField>
        </Stack>
      ) : null}
      {canManage ? (
        <>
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
      <Snackbar
        open={isContactAdded}
        autoHideDuration={4000}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
        message={t('profile.contactAdded', { name })}
        data-testid="contact-added"
        onClose={() => {
          setIsContactAdded(false)
        }}
      />
    </Stack>
  )
}
