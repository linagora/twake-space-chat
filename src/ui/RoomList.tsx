import {
  useMutation,
  useQueries,
  useQuery,
  useQueryClient
} from '@tanstack/react-query'
import {
  Fragment,
  useEffect,
  useState,
  type ReactElement,
  type ReactNode
} from 'react'
import { useLocation, useMatch, useNavigate } from 'react-router'

import { Bell, Icon, Planet, Plus, Trash } from '@linagora/twake-icons'
import {
  Alert,
  Collapse,
  List,
  ListSkeleton,
  Menu,
  Typography
} from '@linagora/twake-mui'

import { type RoomListEntry } from '@/application/ports/RoomListCache'
import { type Folder as ChatFolder } from '@/domain/folders'
import { type NotificationLevel } from '@/domain/notifications'
import { computeTotalUnread, isUnread } from '@/domain/readState'
import {
  FOLDER_VIEW,
  folderView,
  isInView,
  type RoomListView
} from '@/domain/roomListView'
import { type PublicRoom, type SpaceChild } from '@/domain/roomManagement'
import { isClosedQuery, normalizeForSearch } from '@/domain/search'
import {
  arrangeRooms,
  parentSpaceOf,
  staysInTree,
  type SpaceNode
} from '@/domain/spaceTree'
import { CappedList } from '@/ds/CappedList/CappedList'
import { FilterChips } from '@/ds/FilterChips/FilterChips'
import { IconAction } from '@/ds/IconAction/IconAction'
import { LiveStatus } from '@/ds/LiveStatus/LiveStatus'
import { MenuAction } from '@/ds/MenuAction/MenuAction'
import { PaneSnackbar } from '@/ds/PaneSnackbar/PaneSnackbar'
import {
  RoomRow,
  roomAvatarSize,
  type RoomRowProps
} from '@/ds/RoomRow/RoomRow'
import {
  SectionTitle,
  type SectionTitleProps
} from '@/ds/SectionTitle/SectionTitle'
import { SidebarHeader } from '@/ds/SidebarHeader/SidebarHeader'
import { Stack } from '@/ds/Stack/Stack'
import { EditSquare } from '@/ds/icons'
import { EASE_OUT } from '@/ds/motion'

import { ConfirmDialog } from './ConfirmDialog'
import { PersonAvatar } from './PersonAvatar'
import { PublicRoomsDialog } from './PublicRoomsDialog'
import { QuickSwitcher } from './QuickSwitcher'
import { RoomRowMenu } from './RoomRowMenu'
import { RoomSelectionBar } from './RoomSelectionBar'
import {
  useToggleVoiceRoom,
  useVoiceCalls,
  VoiceParticipants
} from './VoiceRooms'
import { useChatApp } from './chatAppContext'
import {
  createBase,
  createHubPath,
  createPath,
  type CreateKind
} from './createPath'
import { useDisplayPreferences } from './displayPreferences'
import { draftKey, readDraft, useDraftsVersion } from './drafts'
import { describeTyping } from './format'
import {
  chatKeys,
  permissionsQuery,
  roomListQuery,
  syncStateQuery
} from './queries'
import { matchesRoom, roomLabel } from './rankRooms'
import { roomBadgeKind } from './roomBadgeKind'
import { describeLastMessage, describeTime, excerptAround } from './roomRowText'
import { readStringList, writeStringList } from './storedList'
import { folderEditPath, folderLabel, useFolders } from './useFolders'
import { useI18n } from './useI18n'
import { useMyAssistantRoomId } from './useMyBot'

const isFolderView = (view: RoomListView): view is `folder:${string}` =>
  view.startsWith(FOLDER_VIEW)

/** How long the hierarchy of a space is kept before it is asked again. */
const SPACE_CHILDREN_STALE_MS = 60_000

/** The messages are searched once the user stops typing for this long. */
const MESSAGE_SEARCH_DELAY_MS = 250

/** Set once the room list first shows rooms (time to the room list). */
const ROOM_LIST_MARK = 'twake-chat:room-list'

/** The name of the icon of a muted room; none when it is not. */
function describeMute(
  entry: RoomListEntry,
  t: ReturnType<typeof useI18n>['t']
): string | undefined {
  // Absent from a list kept by an older session
  const level = entry.notificationLevel as NotificationLevel | undefined
  return level === 'mentions' || level === 'none'
    ? t(`info.level.${level}`)
    : undefined
}

/** The sections of the list that fold, by a key that is never translated. */
type FoldableSection = 'spaces' | 'channels' | 'directs' | 'low_priority'

/**
 * What the user folded, on this device: the ids of spaces, or the keys of
 * sections.
 */
function useFolded(
  name: 'twake-chat.folded-spaces' | 'twake-chat.folded-sections',
  userId: string
): [ReadonlySet<string>, (id: string) => void] {
  // Per account: two accounts do not share a room list
  const key = `${name}:${userId}`
  const [folded, setFolded] = useState<ReadonlySet<string>>(
    () => new Set(readStringList(localStorage, key))
  )
  const toggle = (id: string): void => {
    const next = new Set(folded)
    if (!next.delete(id)) next.add(id)
    setFolded(next)
    writeStringList(localStorage, key, [...next])
  }
  return [folded, toggle]
}

export function RoomList(): ReactElement {
  const { t, lang } = useI18n()
  const { app, accountKey } = useChatApp()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  // The direct room with the assistant: kept at the top of the list (D27)
  const assistantRoomId = useMyAssistantRoomId()
  const match = useMatch('/rooms/:roomId')
  const selectedId = match?.params.roomId
    ? decodeURIComponent(match.params.roomId)
    : null
  const [filter, setFilter] = useState('')
  const [isBrowsingPublic, setIsBrowsingPublic] = useState(false)
  const location = useLocation()
  const backState = location.state as { folderCreated?: string } | null
  // Back from « Create folder »: its chip chosen, and said (D326)
  const [view, setView] = useState<RoomListView>(
    backState?.folderCreated
      ? (`${FOLDER_VIEW}${backState.folderCreated}` as RoomListView)
      : 'all'
  )
  // Read again when a conversation gains or loses its draft
  useDraftsVersion()
  // The compact view of the settings: smaller avatars, tighter rows
  const display = useDisplayPreferences()
  const isDense = display.density === 'compact'
  // The selection mode (ORG-15): the ticked rooms, null when it is off, and
  // the last one ticked, from which a shift press ticks a range
  const [selected, setSelected] = useState<ReadonlySet<string> | null>(null)
  const [anchorId, setAnchorId] = useState<string | null>(null)
  // The pen opens the Create page, the folder the form of a Space (D187)
  const { pathname, search } = location
  const startCreating = (kind: CreateKind, parent?: string): void => {
    void navigate(createPath(kind, pathname, { parent }))
  }
  const [folded, toggleFolded] = useFolded(
    'twake-chat.folded-spaces',
    accountKey
  )
  const [foldedSections, toggleFoldedSection] = useFolded(
    'twake-chat.folded-sections',
    accountKey
  )
  const { data: entries = [] } = useQuery(roomListQuery(app, accountKey))
  // « All », then the folders, built-in or not, one chip each, in their
  // order (D238, D348, D354)
  const { folders, remove: removeFolder } = useFolders()
  const [folderToDelete, setFolderToDelete] = useState<ChatFolder>()
  const [isFolderDeleted, setIsFolderDeleted] = useState(false)
  const [isFolderCreated, setIsFolderCreated] = useState(
    backState?.folderCreated !== undefined
  )
  const [folderMenu, setFolderMenu] = useState<
    { folder: ChatFolder; anchor: HTMLElement } | undefined
  >()
  // The people in each voice room, and the press on its row (D61)
  const voiceCalls = useVoiceCalls(
    entries.filter(entry => entry.room.isVoice).map(entry => entry.room.id)
  )
  const voiceRoom = useToggleVoiceRoom()
  // The time to the room list, read by the perf e2e test: the first time
  // rooms are on screen in this page
  const hasRooms = entries.length > 0
  const { mentionCount } = computeTotalUnread(entries.map(e => e.unread))
  useEffect(() => {
    if (hasRooms && performance.getEntriesByName(ROOM_LIST_MARK).length === 0) {
      performance.mark(ROOM_LIST_MARK)
    }
  }, [hasRooms])
  const { data: syncState = 'initial' } = useQuery(
    syncStateQuery(app, accountKey)
  )
  const isSyncing = syncState === 'initial'

  // A folder deleted, or a built-in hidden, gives way to « All »
  const shownView: RoomListView = folders.some(
    folder => folderView(folder) === view
  )
    ? view
    : 'all'
  const needle = normalizeForSearch(filter.trim())
  // A word closed with a space matches that whole word only (D392)
  const isWhole = isClosedQuery(filter)
  // The people of the directory a search finds, under the rooms (D147)
  const contactQuery = filter.trim()
  // The messages keep the trailing space: it closes the last word
  const messageQuery = filter.trimStart()
  const { data: contacts = [] } = useQuery({
    queryKey: chatKeys.contacts(accountKey, contactQuery),
    enabled: app.contacts.searchContacts !== null && contactQuery.length >= 2,
    queryFn: () => app.contacts.searchContacts?.(contactQuery, 'keyboard') ?? []
  })
  // The messages this device has read that hold the words (local index, D21),
  // asked once the user stops typing, at most 20 of them
  const [messageTerm, setMessageTerm] = useState('')
  useEffect(() => {
    const timer = setTimeout(() => {
      setMessageTerm(contactQuery.length >= 2 ? messageQuery : '')
    }, MESSAGE_SEARCH_DELAY_MS)
    return () => {
      clearTimeout(timer)
    }
  }, [contactQuery, messageQuery])
  const { data: foundMessages = [] } = useQuery({
    queryKey: chatKeys.roomListMessages(accountKey, messageTerm),
    enabled: messageTerm !== '',
    queryFn: () =>
      app.messages.searchAllMessages(
        messageTerm,
        entries.map(entry => entry.room.id)
      )
  })
  // The public directory of the homeserver: a space or channel made public
  // is found here, not only in Spotchat (D42)
  const { data: publicRooms = [] } = useQuery({
    queryKey: chatKeys.publicRooms(accountKey, contactQuery),
    enabled: contactQuery.length >= 2,
    queryFn: () => app.rooms.fetchPublicRooms(contactQuery)
  })
  const joinPublic = useMutation({
    mutationFn: async (room: PublicRoom) => {
      // On approval (knock): a request, no room to open until it is accepted
      const isOnApproval = room.access === 'approval'
      const result = isOnApproval
        ? await app.pages.followPage(room, 'pointer')
        : await app.rooms.joinRoom(room.roomId, 'pointer')
      if (!result.ok) throw new Error('join_failed')
      return isOnApproval ? null : room.roomId
    },
    onSuccess: roomId => {
      if (roomId === null) return
      setFilter('')
      void queryClient.invalidateQueries({
        queryKey: roomListQuery(app, accountKey).queryKey
      })
      void navigate(`/rooms/${encodeURIComponent(roomId)}`)
    }
  })
  // A contact opens the direct conversation with them, made if need be
  const openContact = useMutation({
    mutationFn: async (userId: string) => {
      const result = await app.rooms.startDirectChat(userId, 'pointer')
      if (!result.ok) throw new Error(result.error)
      return result.roomId
    },
    onSuccess: roomId => {
      setFilter('')
      void navigate(`/rooms/${encodeURIComponent(roomId)}`)
    }
  })
  const matches = (entry: RoomListEntry): boolean =>
    matchesRoom(entry, needle, isWhole)
  const spaceIds = entries
    .filter(entry => entry.room.isSpace)
    .map(entry => entry.room.id)
  // The spaces the user may add a room to (`m.space.child`)
  const spacePermissions = useQueries({
    queries: spaceIds.map(id => permissionsQuery(app, accountKey, id))
  })
  const addableSpaces = new Set(
    spaceIds.filter(
      (_, index) => spacePermissions[index]?.data?.canAddChildren === true
    )
  )
  // The sub-spaces of the user's spaces they may join without an invitation,
  // not joined yet: shown under their space, a press joins them (D202)
  const spaceChildren = useQueries({
    queries: spaceIds.map(spaceId => ({
      queryKey: chatKeys.spaceChildren(accountKey, spaceId),
      queryFn: () => app.rooms.fetchSpaceChildren(spaceId),
      staleTime: SPACE_CHILDREN_STALE_MS
    }))
  })
  const joinedIds = new Set(entries.map(entry => entry.room.id))
  const joinableUnder = (spaceId: string): readonly SpaceChild[] =>
    shownView === 'all' || shownView === 'spaces'
      ? (spaceChildren[spaceIds.indexOf(spaceId)]?.data ?? []).filter(
          child =>
            child.isSpace &&
            child.isJoinable &&
            !joinedIds.has(child.roomId) &&
            normalizeForSearch(child.name).includes(needle)
        )
      : []
  const joinSubspace = useMutation({
    mutationFn: async (roomId: string) => {
      const result = await app.rooms.joinRoom(roomId, 'pointer')
      if (!result.ok) throw new Error('join_failed')
      return roomId
    },
    onSuccess: roomId => {
      void queryClient.invalidateQueries({
        queryKey: roomListQuery(app, accountKey).queryKey
      })
      void navigate(`/rooms/${encodeURIComponent(roomId)}`)
    }
  })
  const assistantEntry = entries.find(
    entry => entry.room.id === assistantRoomId && matches(entry)
  )
  const visible = entries.filter(
    entry =>
      matches(entry) &&
      entry.room.id !== assistantRoomId &&
      isInView(entry, shownView, selectedId, entries, folders)
  )
  // Favourites on top, low priority at the bottom; the rest by kind, each
  // channel and sub-space under its space (D2b). A favourite that lives in
  // a space stays in its space too: the space keeps all its channels. Its
  // space out of view (a filter, a search), it shows once, in Favourites
  // A search ignores pins and low priority: every match is in its section
  // (D238)
  const filed =
    needle !== ''
      ? visible
      : visible.filter(
          entry =>
            staysInTree(entry) &&
            (entry.tag !== 'favourite' ||
              entry.room.isSpace ||
              parentSpaceOf(entry, visible) !== undefined)
        )
  const arranged = arrangeRooms(filed)

  const select = (roomId: string, isRange: boolean): void => {
    const next = new Set(selected ?? [])
    // The rows on screen, in order: a folded section has none
    const ids = [
      ...document.querySelectorAll<HTMLElement>('[data-select-id]')
    ].map(element => element.dataset.selectId ?? '')
    const from = anchorId === null ? -1 : ids.indexOf(anchorId)
    const to = ids.indexOf(roomId)
    if (isRange && from >= 0 && to >= 0) {
      for (const id of ids.slice(Math.min(from, to), Math.max(from, to) + 1)) {
        next.add(id)
      }
    } else if (!next.delete(roomId)) next.add(roomId)
    setSelected(next)
    setAnchorId(roomId)
  }
  const stopSelecting = (): void => {
    setSelected(null)
    setAnchorId(null)
  }

  const draftOf = (roomId: string): string | undefined => {
    // The open room shows its draft in the composer
    const draft = roomId === selectedId ? '' : readDraft(draftKey(roomId))
    return draft === '' ? undefined : t('rooms.draft', { text: draft })
  }

  const renderRow = (
    entry: RoomListEntry,
    depth: number,
    expander?: RoomRowProps['expander'],
    action?: ReactNode,
    isAssistant = false,
    parent?: RoomListEntry
  ): ReactElement => {
    // A voice room: its row joins and leaves the call, and shows who is in it
    const isVoice = entry.room.isVoice === true
    const voice = voiceCalls.get(entry.room.id)
    return (
      <RoomRow
        key={entry.room.id}
        data-testid="room-row"
        name={roomLabel(entry)}
        query={filter}
        time={describeTime(entry, lang, display.clock)}
        isDense={isDense}
        {...describeLastMessage(entry, t, lang)}
        mutedLabel={describeMute(entry, t)}
        pinnedLabel={entry.tag === 'favourite' ? t('rooms.pinned') : undefined}
        encryptedLabel={
          entry.room.isEncrypted === true ? t('rooms.encrypted') : undefined
        }
        assistantLabel={
          entry.room.hasAssistant === true ? t('rooms.hasAssistant') : undefined
        }
        unreadCount={entry.unread.unreadCount || (entry.silentCount ?? 0)}
        hasMention={entry.unread.mentionCount > 0}
        unreadLabel={t('rooms.unread', {
          smart_count: entry.unread.unreadCount || (entry.silentCount ?? 0)
        })}
        isSelected={entry.room.id === selectedId}
        kind={isAssistant ? undefined : roomBadgeKind(entry.room)}
        avatar={
          isAssistant ||
          entry.room.avatarUrl ||
          (entry.room.kind === 'direct' && entry.room.directUserId) ? (
            <PersonAvatar
              name={roomLabel(entry)}
              mxcUrl={entry.room.avatarUrl ?? null}
              size={roomAvatarSize(depth, isDense)}
              isAssistant={isAssistant}
              presenceOf={
                entry.room.kind === 'direct' ? entry.room.directUserId : null
              }
            />
          ) : undefined
        }
        menu={
          selected ? undefined : (
            <RoomRowMenu
              entry={entry}
              onSelect={() => {
                select(entry.room.id, false)
              }}
              onLeft={() => {
                if (selectedId === entry.room.id) void navigate('/')
              }}
            />
          )
        }
        selection={
          selected ? { isChecked: selected.has(entry.room.id) } : undefined
        }
        selectId={entry.room.id}
        onSelect={isRange => {
          select(entry.room.id, isRange)
        }}
        action={action}
        detail={
          describeTyping(entry.typing?.map(({ name }) => name) ?? [], t) ??
          draftOf(entry.room.id) ??
          (parent ? roomLabel(parent) : undefined)
        }
        depth={depth}
        expander={expander}
        participants={
          isVoice ? (
            <VoiceParticipants
              roomId={entry.room.id}
              userIds={voice?.members.map(member => member.userId) ?? []}
            />
          ) : undefined
        }
        isPressed={isVoice ? voice?.isJoined === true : undefined}
        onOpen={() => {
          if (isVoice) voiceRoom.toggle(entry.room.id, voice?.isJoined === true)
          else void navigate(`/rooms/${encodeURIComponent(entry.room.id)}`)
        }}
      />
    )
  }
  // A space, then what it holds when it is open; a search opens them all
  const renderSpace = (
    node: SpaceNode<RoomListEntry>,
    depth: number
  ): ReactNode[] => {
    const { id, name } = node.item.room
    const isOpen = needle !== '' || !folded.has(id)
    const joinable = joinableUnder(id)
    // A space shows its chevron only when it holds rooms: nothing to fold
    const canFold = node.children.length > 0 || joinable.length > 0
    return [
      renderRow(
        node.item,
        depth,
        canFold
          ? {
              isOpen,
              label: t(isOpen ? 'rooms.fold' : 'rooms.unfold', {
                name: name || id
              }),
              onToggle: () => {
                toggleFolded(id)
                app.tracking.trackUiAction({
                  name: 'space_folded',
                  isFolded: isOpen,
                  input: 'pointer'
                })
              }
            }
          : undefined,
        // A subspace of a space at the top, left of its menu, for whoever
        // may add a room to it (`m.space.child`): never a refusal at the end
        depth === 0 && addableSpaces.has(id) ? (
          <IconAction
            size="small"
            label={t('rooms.addSubspaceTo', { name: name || id })}
            tooltip={t('rooms.addSubspace')}
            data-testid="add-subspace"
            onClick={() => {
              startCreating('space', id)
            }}
          >
            <Icon icon={Plus} size={14} />
          </IconAction>
        ) : undefined
      ),
      // What it holds folds and unfolds under it (D34): an item of the list
      // that holds a list, gone from the page once folded
      <Collapse
        key={`under:${id}`}
        component="li"
        in={isOpen}
        timeout={200}
        easing={EASE_OUT}
        unmountOnExit
      >
        <List dense disablePadding>
          {node.children.flatMap(child =>
            child.item.room.isSpace
              ? renderSpace(child, depth + 1)
              : [renderRow(child.item, depth + 1)]
          )}
          {joinable.map(child => (
            <RoomRow
              key={child.roomId}
              data-testid="joinable-subspace-row"
              name={child.name}
              query={filter}
              preview={t('switcher.join', { smart_count: child.memberCount })}
              isDense={isDense}
              kind="space"
              depth={depth + 1}
              unreadCount={0}
              hasMention={false}
              unreadLabel=""
              isSelected={false}
              onOpen={() => {
                joinSubspace.mutate(child.roomId)
              }}
            />
          ))}
        </List>
      </Collapse>
    ]
  }
  // A section folds as a space does (D37); a search opens them all
  const sectionExpander = (
    section: FoldableSection
  ): NonNullable<SectionTitleProps['expander']> => {
    const isOpen = needle !== '' || !foldedSections.has(section)
    return {
      isOpen,
      onToggle: () => {
        toggleFoldedSection(section)
        app.tracking.trackUiAction({
          name: 'room_section_folded',
          section,
          isFolded: isOpen,
          input: 'pointer'
        })
      }
    }
  }
  const inSpace = (node: SpaceNode<RoomListEntry>): RoomListEntry[] => [
    node.item,
    ...node.children.flatMap(inSpace)
  ]
  const lowPriority = visible.filter(entry => entry.tag === 'low_priority')
  const isNew = (entry: RoomListEntry): boolean => isUnread(entry.unread)
  const favouriteRows = visible
    .filter(entry => entry.tag === 'favourite' && !entry.room.isSpace)
    .map(entry =>
      renderRow(
        entry,
        0,
        undefined,
        undefined,
        false,
        parentSpaceOf(entry, entries)
      )
    )
  // A pinned space shows once, on top with its channels, not in the tree
  const pinnedSpaces = arranged.spaces.filter(
    node => node.item.tag === 'favourite'
  )
  const treeSpaces = arranged.spaces.filter(
    node => node.item.tag !== 'favourite'
  )
  const pinnedRows = [
    ...favouriteRows,
    ...pinnedSpaces.flatMap(node => renderSpace(node, 0))
  ]
  // A space sits where its most recent room would: an active channel does
  // not sink with a quiet space
  const placeOf = (node: SpaceNode<RoomListEntry>): number =>
    Math.min(...inSpace(node).map(entry => visible.indexOf(entry)))
  const roomSections: {
    /** None for the list of the Figma mockups: one list, no titles */
    title?: string
    rows: ReactNode[]
    /** A section that folds, with its rooms: their unread count shows then */
    fold?: { section: FoldableSection; entries: readonly RoomListEntry[] }
  }[] =
    // The Figma list: the pinned rooms, then every room by its last
    // activity, each space with its rooms under it; low priority at the end
    needle !== ''
      ? // A search: Groups, then Direct messages (the messages and the
        // directory follow, D238)
        [
          {
            title: t('rooms.groups'),
            rows: [
              ...arranged.spaces.flatMap(node => renderSpace(node, 0)),
              ...arranged.channels.map(entry => renderRow(entry, 0))
            ]
          },
          {
            title: t('rooms.directs'),
            rows: arranged.directs.map(entry => renderRow(entry, 0))
          }
        ]
      : display.roomOrder === 'recent'
        ? [
            {
              rows: [
                ...pinnedRows,
                ...[
                  ...treeSpaces.map(node => ({
                    at: placeOf(node),
                    rows: () => renderSpace(node, 0)
                  })),
                  ...[...arranged.channels, ...arranged.directs].map(entry => ({
                    at: visible.indexOf(entry),
                    rows: () => [renderRow(entry, 0)]
                  }))
                ]
                  .sort((first, then) => first.at - then.at)
                  .flatMap(item => item.rows())
              ]
            },
            {
              title: t('rooms.lowPriority'),
              rows: lowPriority.map(entry => renderRow(entry, 0)),
              fold: { section: 'low_priority', entries: lowPriority }
            }
          ]
        : [
            {
              title: t('rooms.favourites'),
              rows: pinnedRows
            },
            // The rooms with new messages first; a channel of a space
            // stays under its space (D261)
            {
              title: t('rooms.new'),
              rows: [...arranged.channels, ...arranged.directs]
                .filter(isNew)
                .sort(
                  (first, then) =>
                    visible.indexOf(first) - visible.indexOf(then)
                )
                .map(entry => renderRow(entry, 0))
            },
            {
              title: t('rooms.spaces'),
              rows: treeSpaces.flatMap(node => renderSpace(node, 0)),
              fold: {
                section: 'spaces',
                entries: treeSpaces.flatMap(inSpace)
              }
            },
            {
              title: t('rooms.groups'),
              rows: arranged.channels
                .filter(entry => !isNew(entry))
                .map(entry => renderRow(entry, 0)),
              // Folded, its count tells of the unread groups shown in New
              fold: { section: 'channels', entries: arranged.channels }
            },
            {
              title: t('rooms.directs'),
              rows: arranged.directs
                .filter(entry => !isNew(entry))
                .map(entry => renderRow(entry, 0)),
              fold: { section: 'directs', entries: arranged.directs }
            },
            {
              title: t('rooms.lowPriority'),
              rows: lowPriority.map(entry => renderRow(entry, 0)),
              fold: { section: 'low_priority', entries: lowPriority }
            }
          ]
  const sections = [...roomSections]
  // The messages come before the people of the directory (D238)
  const contactSection = {
    title: t('rooms.global'),
    rows: (shownView === 'all' || shownView === 'directs' ? contacts : []).map(
      contact => (
        <RoomRow
          key={contact.userId}
          data-testid="contact-row"
          name={contact.displayName}
          query={filter}
          preview={contact.userId}
          isDense={isDense}
          avatar={
            <PersonAvatar
              name={contact.displayName}
              mxcUrl={contact.avatarUrl}
              size={roomAvatarSize(0, isDense)}
            />
          }
          unreadCount={0}
          hasMention={false}
          unreadLabel=""
          isSelected={false}
          onOpen={() => {
            openContact.mutate(contact.userId)
          }}
        />
      )
    )
  }
  // Only in the rooms still joined; a stale answer is not shown for new letters
  const entryOf = new Map(entries.map(entry => [entry.room.id, entry]))
  const messageRows = foundMessages.flatMap(message => {
    const entry = entryOf.get(message.roomId)
    if (!entry || messageTerm !== messageQuery) return []
    if (!isInView(entry, shownView, selectedId, entries, folders)) return []
    return [
      <RoomRow
        key={message.messageId}
        data-testid="message-row"
        name={roomLabel(entry)}
        time={new Date(message.sentAt).toLocaleDateString(lang)}
        isDense={isDense}
        previewQuery={messageTerm}
        preview={`${message.senderName}: ${excerptAround(message.text, messageTerm)}`}
        avatar={
          entry.room.avatarUrl ? (
            <PersonAvatar
              name={roomLabel(entry)}
              mxcUrl={entry.room.avatarUrl}
              size={roomAvatarSize(0, isDense)}
            />
          ) : undefined
        }
        kind={roomBadgeKind(entry.room)}
        unreadCount={0}
        hasMention={false}
        unreadLabel=""
        isSelected={false}
        onOpen={() => {
          app.tracking.trackUiAction({
            name: 'room_list_message_opened',
            input: 'pointer'
          })
          const at = new URLSearchParams({
            event: message.messageId,
            q: messageTerm
          })
          void navigate(
            `/rooms/${encodeURIComponent(message.roomId)}?${at.toString()}`
          )
        }}
      />
    ]
  })
  sections.push({ title: t('switcher.messages'), rows: messageRows })
  sections.push(contactSection)
  // Only under « All » and « Direct » (contacts), « All » (public rooms)
  const directory =
    filter.trim() === '' || shownView !== 'all'
      ? []
      : publicRooms.filter(room => !joinedIds.has(room.roomId))
  sections.push({
    title: t('switcher.directory'),
    rows: directory.map(room => {
      const members = t(
        room.access === 'approval' ? 'switcher.ask' : 'switcher.join',
        { smart_count: room.memberCount }
      )
      return (
        <RoomRow
          key={room.roomId}
          data-testid="directory-row"
          name={room.name}
          query={filter}
          preview={room.topic ? `${members} · ${room.topic}` : members}
          isDense={isDense}
          kind="channel"
          unreadCount={0}
          hasMention={false}
          unreadLabel=""
          isSelected={false}
          onOpen={() => {
            joinPublic.mutate(room)
          }}
        />
      )
    })
  })
  const isEmpty =
    visible.length === 0 &&
    contactSection.rows.length === 0 &&
    messageRows.length === 0 &&
    directory.length === 0
  // A search or a chip that finds nothing says so, never « No conversation yet »
  const emptyText =
    needle !== ''
      ? t('rooms.emptySearch')
      : shownView === 'all'
        ? t('rooms.empty')
        : t('rooms.emptyView')

  return (
    <>
      {/* The account is in the menu of the app bar, not here */}
      <SidebarHeader
        title={t('rooms.heading')}
        actions={
          <>
            {/* The bell opens Activity in the left pane, with the mentions (D182) */}
            <IconAction
              size="small"
              color="primary"
              label={t('activity.title')}
              badge={{
                count: mentionCount,
                label: t('activity.mentionCount', { smart_count: mentionCount })
              }}
              data-testid="nav-activity"
              onClick={() => {
                app.tracking.trackUiAction({
                  name: 'app_frame_used',
                  target: 'activity',
                  input: 'pointer'
                })
                void navigate(`${createBase(pathname)}/activity`)
              }}
            >
              <Icon icon={Bell} size={20} />
            </IconAction>
            <IconAction
              size="small"
              color="primary"
              label={t('create.title')}
              data-testid="create-room"
              onClick={() => {
                void navigate(createHubPath(pathname))
              }}
            >
              <EditSquare
                width={20}
                height={20}
                fill="currentColor"
                aria-hidden
              />
            </IconAction>
          </>
        }
        search={{
          placeholder: t('rooms.search'),
          componentsProps: {
            inputBase: { inputProps: { 'data-testid': 'room-list-search' } }
          },
          value: filter,
          onChange: event => {
            // Once per search, never the text typed
            if (filter === '' && event.target.value !== '') {
              app.tracking.trackUiAction({
                name: 'room_list_filtered',
                input: 'keyboard'
              })
            }
            setFilter(event.target.value)
          },
          onClear: () => {
            setFilter('')
          }
        }}
        searchAction={
          // The public spaces and channels not joined yet (D206)
          <IconAction
            size="small"
            label={t('rooms.browsePublic.open')}
            data-testid="browse-public-rooms"
            onClick={() => {
              setIsBrowsingPublic(true)
            }}
          >
            <Icon icon={Planet} size={16} />
          </IconAction>
        }
      />
      {isBrowsingPublic ? (
        <PublicRoomsDialog
          joinedIds={new Set(entries.map(entry => entry.room.id))}
          onClose={() => {
            setIsBrowsingPublic(false)
          }}
        />
      ) : null}
      <FilterChips
        scrollLabels={{
          more: t('common.moreFilters'),
          back: t('common.previousFilters')
        }}
        label={t('rooms.views')}
        data-testid="room-view"
        options={[
          { value: 'all', label: t('rooms.viewAll') },
          ...folders.map(folder => ({
            value: folderView(folder),
            label: folder.emoji
              ? `${folder.emoji} ${folderLabel(folder, t)}`
              : folderLabel(folder, t),
            color: folder.color,
            onContextMenu: (anchor: HTMLElement) => {
              setFolderMenu({ folder, anchor })
            }
          }))
        ]}
        value={shownView}
        onChange={value => {
          setView(value)
          app.tracking.trackUiAction({
            name: 'room_list_view_chosen',
            view: isFolderView(value) ? 'folder' : value,
            input: 'pointer'
          })
        }}
      />
      {folderMenu ? (
        <Menu
          open
          anchorEl={folderMenu.anchor}
          onClose={() => {
            setFolderMenu(undefined)
          }}
        >
          <MenuAction
            icon={<Icon icon={EditSquare} size={16} />}
            label={t('folders.edit')}
            data-testid="folder-rename"
            onClick={() => {
              void navigate(folderEditPath(folderMenu.folder), {
                state: { from: pathname + search }
              })
              setFolderMenu(undefined)
            }}
          />
          <MenuAction
            icon={<Icon icon={Trash} size={16} />}
            label={t('folders.delete')}
            isDestructive
            data-testid="folder-delete"
            onClick={() => {
              setFolderToDelete(folderMenu.folder)
              setFolderMenu(undefined)
            }}
          />
        </Menu>
      ) : null}
      <ConfirmDialog
        open={folderToDelete !== undefined}
        title={t('folders.deleteTitle')}
        text={t('folders.deleteText')}
        confirmLabel={t('folders.delete')}
        onClose={() => {
          setFolderToDelete(undefined)
        }}
        onConfirm={() => {
          if (folderToDelete === undefined) return
          void removeFolder(folderToDelete)
          setIsFolderDeleted(true)
        }}
      />
      <PaneSnackbar
        open={isFolderCreated}
        autoHideDuration={4000}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
        message={t('folders.created')}
        onClose={() => {
          setIsFolderCreated(false)
        }}
      />
      <PaneSnackbar
        open={isFolderDeleted}
        autoHideDuration={4000}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
        message={t('folders.deleted')}
        onClose={() => {
          setIsFolderDeleted(false)
        }}
      />
      {selected ? (
        <RoomSelectionBar
          roomIds={[...selected]}
          allMuted={
            selected.size > 0 &&
            entries
              .filter(entry => selected.has(entry.room.id))
              .every(entry => entry.notificationLevel === 'none')
          }
          canLeave={entries.every(
            entry =>
              !selected.has(entry.room.id) || entry.room.kind !== 'direct'
          )}
          onDone={stopSelecting}
          onLeft={left => {
            if (selectedId && left.includes(selectedId)) void navigate('/')
          }}
        />
      ) : null}
      {joinPublic.isError ? (
        <Alert severity="error" role="alert" data-testid="directory-join-error">
          {t('switcher.joinFailed')}
        </Alert>
      ) : null}
      {joinPublic.isSuccess && joinPublic.data === null ? (
        <Alert severity="info" role="status" data-testid="directory-asked">
          {t('switcher.asked')}
        </Alert>
      ) : null}
      {joinSubspace.isError ? (
        <Alert severity="error" role="alert" data-testid="subspace-join-error">
          {t('switcher.joinFailed')}
        </Alert>
      ) : null}
      {openContact.isError ? (
        <Alert severity="error" role="alert" data-testid="contact-open-error">
          {t('contacts.openFailed')}
        </Alert>
      ) : null}
      {voiceRoom.error ? (
        <Alert severity="error" role="alert" data-testid="voice-room-error">
          {t(`call.error.${voiceRoom.error}`)}
        </Alert>
      ) : null}
      <Stack
        grow
        scroll
        data-testid="room-list"
        onNearEnd={() => {
          // ponytail: the other views filter the rooms synced so far; a
          // favourite past the window shows once All has scrolled to it
          // (a sliding sync list filtered by tag if users miss some)
          if (needle === '' && shownView === 'all')
            void app.rooms.loadMoreRooms()
        }}
      >
        {assistantEntry ? (
          <List disablePadding data-testid="assistant-room">
            {renderRow(assistantEntry, 0, undefined, undefined, true)}
          </List>
        ) : null}
        {isSyncing && entries.length === 0 ? <ListSkeleton count={8} /> : null}
        {sections.map(({ title, rows, fold }) => {
          if (rows.length === 0) return null
          if (!title)
            // Right under the chips: their own padding is the gap
            return (
              <List key="all" disablePadding>
                {rows}
              </List>
            )
          // A category of the sections takes a fifth of the screen at most
          const list =
            display.roomOrder === 'sections' && needle === '' ? (
              <CappedList
                labels={{
                  more: t('roomLine.showMore'),
                  less: t('roomLine.showLess')
                }}
              >
                <List dense>{rows}</List>
              </CappedList>
            ) : (
              <List dense>{rows}</List>
            )
          if (!fold) {
            return (
              <Fragment key={title}>
                <SectionTitle>{title}</SectionTitle>
                {list}
              </Fragment>
            )
          }
          const expander = sectionExpander(fold.section)
          const total = computeTotalUnread(
            fold.entries.map(entry => entry.unread)
          )
          return (
            <Fragment key={title}>
              <SectionTitle
                expander={expander}
                unread={{
                  count: total.unreadCount,
                  hasMention: total.mentionCount > 0,
                  label: t('rooms.unread', { smart_count: total.unreadCount })
                }}
              >
                {title}
              </SectionTitle>
              {/* A block of its own: in the scrolling column the Collapse
                    (overflow hidden) would shrink and its rooms spill over the next title */}
              <div>
                <Collapse
                  in={expander.isOpen}
                  timeout={200}
                  easing={EASE_OUT}
                  unmountOnExit
                >
                  {list}
                </Collapse>
              </div>
            </Fragment>
          )
        })}
        {/* Said when a filter or a search leaves nothing, and the count of a search (WCAG 4.1.3) */}
        <LiveStatus
          text={
            isSyncing
              ? ''
              : isEmpty
                ? emptyText
                : needle !== ''
                  ? t('rooms.found', { smart_count: visible.length })
                  : ''
          }
        />
        {!isSyncing && isEmpty ? (
          <Stack padding={2}>
            <Typography variant="body2" color="text.secondary">
              {emptyText}
            </Typography>
          </Stack>
        ) : null}
      </Stack>
      <QuickSwitcher />
    </>
  )
}
