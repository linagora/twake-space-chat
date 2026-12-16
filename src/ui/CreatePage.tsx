import { useMutation, useQuery } from '@tanstack/react-query'
import { useState, type ReactElement } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router'

import {
  Icon,
  Lightbulb,
  Peoples,
  Previous,
  type IconProps
} from '@linagora/twake-icons'
import {
  Alert,
  List,
  ListItem,
  ListItemButton,
  ListItemText,
  Typography
} from '@linagora/twake-mui'

import { normalizeForSearch } from '@/domain/search'
import { EmptyState } from '@/ds/EmptyState/EmptyState'
import { IconAction } from '@/ds/IconAction/IconAction'
import { PaneHeader } from '@/ds/PaneHeader/PaneHeader'
import { SearchField } from '@/ds/SearchField/SearchField'
import { Stack } from '@/ds/Stack/Stack'
import { TintedIcon } from '@/ds/TintedIcon/TintedIcon'
import { Campaign, Space } from '@/ds/icons'

import { ListRowButton, ListRows } from '@/ds/ListRow/ListRow'
import { roomAvatarSize } from '@/ds/RoomRow/RoomRow'

import { useOwnProfile } from './AppFrame'
import { PersonAvatar } from './PersonAvatar'
import { ContactSections } from './ContactSections'
import { useChatApp } from './chatAppContext'
import { createBase, createPath, type CreateKind } from './createPath'
import { roomListQuery } from './queries'
import {
  useContactChoices,
  useIsAddressBookPending,
  useRecentPeople
} from './useContactChoices'
import { useI18n } from './useI18n'

/** What the page creates, its round primary icon as in the Figma (D187). */
const ENTRIES: readonly {
  kind: CreateKind
  icon: IconProps['icon']
}[] = [
  { kind: 'group', icon: Peoples },
  { kind: 'feed', icon: Campaign },
  { kind: 'space', icon: Space },
  { kind: 'page', icon: Campaign },
  { kind: 'forum', icon: Lightbulb }
]

/**
 * The title: « Create in <space> » once the room list knows the space,
 * « Create » otherwise.
 */
function useHubTitle(parent: string | undefined): string {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const { data: entries = [] } = useQuery(roomListQuery(app, accountKey))
  const name = entries.find(({ room }) => room.id === parent)?.room.name
  return name ? t('create.hubIn', { name }) : t('create.hub')
}

/** What can be created, each opening its form, in `parent` when given. */
function CreateKinds({ parent }: { parent?: string }): ReactElement {
  const { t } = useI18n()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  return (
    <List dense>
      {ENTRIES.map(({ kind, icon }) => (
        <ListItem key={kind} disablePadding>
          <ListItemButton
            data-testid={`create-${kind}`}
            onClick={() => {
              void navigate(createPath(kind, pathname, { parent }))
            }}
          >
            <TintedIcon>
              <Icon icon={icon} size={18} />
            </TintedIcon>
            <ListItemText
              primary={t(`create.new.${kind}`)}
              secondary={t(`create.desc.${kind}`)}
            />
          </ListItemButton>
        </ListItem>
      ))}
    </List>
  )
}

/**
 * « My notes (you) »: the room to message oneself, as a contact row with the
 * own avatar. Pressing it opens the notes room, made on the first press.
 * Used by: CreatePage.
 */
function MyNotesRow({
  isPending,
  onOpen
}: {
  isPending: boolean
  onOpen: () => void
}): ReactElement {
  const { t } = useI18n()
  const { name, mxcUrl } = useOwnProfile()
  return (
    <ListRows hasAvatars>
      <ListItem disablePadding>
        <ListRowButton
          data-testid="create-my-notes"
          disabled={isPending}
          onClick={onOpen}
        >
          <PersonAvatar
            name={name}
            mxcUrl={mxcUrl}
            size={roomAvatarSize(0, false)}
          />
          <ListItemText primary={t('create.myNotes')} />
        </ListRowButton>
      </ListItem>
    </ListRows>
  )
}

/**
 * The panda card of a user with nobody to talk to: names the full Matrix id,
 * which the search turns into a row. Used by: CreatePage.
 */
function NoContactsCard(): ReactElement {
  const { t } = useI18n()
  return (
    <EmptyState
      isInline
      data-testid="create-no-contacts"
      image="/images/mascot-no-contacts.png"
      title={t('create.noContacts.title')}
    >
      <Typography variant="body2" color="text.secondary">
        {t('contacts.typeFullId')}
      </Typography>
    </EmptyState>
  )
}

/**
 * The error alert under the header when opening a direct chat failed: names
 * the unknown account, the unreachable server, or says it failed.
 * Used by: CreatePage.
 */
function OpenError({
  message,
  userId
}: {
  message: string
  userId: string | undefined
}): ReactElement {
  const { t } = useI18n()
  return (
    <Alert severity="error" role="alert" data-testid="contact-open-error">
      {message === 'unknown_user'
        ? t('contacts.unknownAccount', { id: userId })
        : message === 'server_unreachable'
          ? t('errors.server_unreachable')
          : t('contacts.openFailed')}
    </Alert>
  )
}

/**
 * True when the panda card shows: no search, the address book loaded, and no
 * contact nor recent person to list. Used by: CreatePage.
 */
function isNobodyToShow(
  needle: string,
  isBookPending: boolean,
  peopleCount: number
): boolean {
  return needle === '' && !isBookPending && peopleCount === 0
}

/**
 * The Create page, in the main view beside the room list (D326): what can be
 * created, then the contacts A to Z, each opening its direct conversation.
 * With `?parent=` (« Add a room », « New group » of a space row), the one
 * of that space: its kinds open their form with that parent, while the
 * search and the contacts show as on /new, each opening its direct
 * conversation outside the space (2026-11-29, reverses « no contacts » of
 * D822). Reads the room list query for the
 * name of the space, the « Create » title while it is unknown.
 * Used by: the `/new` routes of RoomsScreen.
 */
export function CreatePage(): ReactElement {
  const { t } = useI18n()
  const { app } = useChatApp()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const [searchParams] = useSearchParams()
  const parent = searchParams.get('parent') ?? undefined
  const title = useHubTitle(parent)
  const [query, setQuery] = useState('')
  const needle = normalizeForSearch(query.trim())
  const shown = useContactChoices(query)
  const recent = useRecentPeople()
  const isBookPending = useIsAddressBookPending()
  const nobodyToShow = isNobodyToShow(
    needle,
    isBookPending,
    shown.length + recent.length
  )
  const open = useMutation({
    mutationFn: async (userId: string) => {
      const result = await app.rooms.startDirectChat(userId, 'pointer')
      if (!result.ok) throw new Error(result.error)
      return result.roomId
    },
    onSuccess: roomId => {
      void navigate(`/rooms/${encodeURIComponent(roomId)}`, { replace: true })
    }
  })
  const { mxcUrl } = useOwnProfile()
  const openNotes = useMutation({
    mutationFn: async () => {
      const result = await app.rooms.openMyNotes(
        { name: t('create.myNotesName'), avatarUrl: mxcUrl },
        'pointer'
      )
      if (!result.ok) throw new Error(result.error)
      return result.roomId
    },
    onSuccess: roomId => {
      void navigate(`/rooms/${encodeURIComponent(roomId)}`, { replace: true })
    }
  })

  return (
    <Stack grow data-testid="create-hub">
      <PaneHeader
        level={1}
        focusKey="create"
        title={title}
        navigation={
          <IconAction
            label={t('regions.back')}
            data-testid="create-back"
            onClick={() => {
              void navigate(createBase(pathname) || '/')
            }}
          >
            <Icon icon={Previous} />
          </IconAction>
        }
      />
      {/* Under the header, where it is seen whatever the scroll */}
      {open.isError ? (
        <OpenError message={open.error.message} userId={open.variables} />
      ) : null}
      {openNotes.isError ? (
        <Alert severity="error" role="alert" data-testid="notes-open-error">
          {t('contacts.openFailed')}
        </Alert>
      ) : null}
      <Stack paddingX={2} paddingY={1}>
        <SearchField
          size="small"
          placeholder={t('rooms.search')}
          value={query}
          onChange={event => {
            setQuery(event.target.value)
          }}
          onClear={() => {
            setQuery('')
          }}
          componentsProps={{
            inputBase: { inputProps: { 'data-testid': 'create-search' } }
          }}
        />
      </Stack>
      <Stack grow scroll>
        {needle === '' ? <CreateKinds parent={parent} /> : null}
        {needle === '' ? (
          <MyNotesRow
            isPending={openNotes.isPending}
            onOpen={() => {
              openNotes.mutate()
            }}
          />
        ) : null}
        <ContactSections
          contacts={shown}
          recent={recent}
          query={query}
          noMatchHint={t('contacts.typeFullId')}
          rowProps={contact => ({
            'data-testid': 'create-contact',
            // The row being opened alone: a server that never answers
            // must not hold the whole list (D365)
            disabled: open.isPending && open.variables === contact.userId,
            onClick: () => {
              open.mutate(contact.userId)
            }
          })}
        />
        {nobodyToShow ? <NoContactsCard /> : null}
      </Stack>
    </Stack>
  )
}
