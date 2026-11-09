import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type ReactElement } from 'react'
import { useNavigate, useSearchParams } from 'react-router'

import { Icon, PersonAdd, Previous, Trash } from '@linagora/twake-icons'
import {
  Alert,
  Button,
  Link,
  ListItemIcon,
  ListItemText,
  Menu,
  MenuItem,
  Typography,
  Snackbar
} from '@linagora/twake-mui'

import { mentionText } from '@/domain/mention'
import { canManageMember } from '@/domain/roomManagement'
import { MAX_NAME_LENGTH } from '@/domain/text'
import { HeroPhoto, PhotoButton } from '@/ds/HeroPhoto/HeroPhoto'
import { IconAction } from '@/ds/IconAction/IconAction'
import { BotBadge } from '@/ds/MessageBubble/MessageBubble'
import { PaneHeader } from '@/ds/PaneHeader/PaneHeader'
import { PanelAction } from '@/ds/PanelCard/PanelCard'
import { HeroName, PanelHero } from '@/ds/PanelHero/PanelHero'
import { Stack } from '@/ds/Stack/Stack'

import { useOwnProfile } from './AppFrame'
import { ConfirmDialog } from './ConfirmDialog'
import { EditContactDialog } from './EditContactDialog'
import { EditOwnProfileDialog } from './EditOwnProfileDialog'
import { PersonAvatar } from './PersonAvatar'
import {
  ContactTiles,
  EmailMenuItem,
  PersonContact,
  type ContactTile
} from './PersonCard'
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
            <HeroName
              name={name}
              component={level === 1 ? 'h2' : 'h3'}
              color="inherit"
            />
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
                  presenceOf={userId}
                />
              </PhotoButton>
            ) : (
              <PersonAvatar
                name={name}
                mxcUrl={avatarUrl}
                size={112}
                isAssistant={assistant.isUser(userId)}
                presenceOf={userId}
              />
            )
          }
        >
          <HeroName name={name} component={level === 1 ? 'h2' : 'h3'}>
            {isBot ? <BotBadge label={t('profile.bot')} /> : null}
            {myBot?.userId === userId ? (
              <span data-testid="verified-by-twake">
                <BotBadge label={t('assistant.verifiedByTwake')} />
              </span>
            ) : null}
          </HeroName>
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
        // The tiles of a person are those of the info of a direct room,
        // everywhere (D188, D355). In a direct room, the user already writes
        // to that person: no Message tile, no Mention in More (D197)
        <ContactTiles
          idPrefix="profile"
          pendingTile={openDirect.isPending ? openDirect.variables : undefined}
          isMoreDisabled={isDirect && !app.contacts.addContact && !email}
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
          onMore={setMoreMenu}
        />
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
              onMention({
                userId,
                name: member ? mentionText(member) : name
              })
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
          <EmailMenuItem
            email={email}
            onDone={() => {
              setMoreMenu(null)
            }}
          />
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
      <PersonContact
        userId={userId}
        name={name}
        person={person}
        paddingY={2}
        isSelf={isSelf}
        isVerifiable
        blockTestId="profile-ignore"
        onFailed={setProblem}
        extraSections={
          // Read only: roles change in « Assign roles » (D353). None in a
          // direct room: two people, no role to tell (D355)
          member && !isDirect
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
      </PersonContact>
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
        message={t('profile.contactAdded', { name })}
        data-testid="contact-added"
        onClose={() => {
          setIsContactAdded(false)
        }}
      />
    </Stack>
  )
}
