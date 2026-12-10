import {
  useMutation,
  useQueries,
  useQuery,
  useQueryClient
} from '@tanstack/react-query'
import {
  Fragment,
  isValidElement,
  useEffect,
  useDeferredValue,
  useLayoutEffect,
  useRef,
  useState,
  type ReactElement,
  type ReactNode
} from 'react'
import { useLocation, useMatch, useNavigate } from 'react-router'

import { Icon, Planet, Trash } from '@linagora/twake-icons'
import {
  Alert,
  Collapse,
  List,
  ListSkeleton,
  Menu,
  Typography
} from '@linagora/twake-mui'

import { markOnce, START_MARKS } from '@/app/startMarks'
import { type RoomListEntry } from '@/application/ports/RoomListCache'
import { STORAGE_KEYS } from '@/domain/extensions'
import { type Folder as ChatFolder } from '@/domain/folders'
import { shareLinkOf } from '@/domain/permalink'
import {
  computeTotalUnread,
  isUnread,
  splitShownUnread
} from '@/domain/readState'
import {
  canBeEmpty,
  FOLDER_VIEW,
  folderView,
  hasRoomsLeftToLoad,
  isInView,
  type RoomListView
} from '@/domain/roomListView'
import { type PublicRoom, type SpaceChild } from '@/domain/roomManagement'
import { safeDecode } from '@/domain/safeDecode'
import { isClosedQuery, normalizeForSearch } from '@/domain/search'
import {
  arrangeRooms,
  parentSpaceOf,
  staysInTree,
  type SpaceNode
} from '@/domain/spaceTree'
import { AddRoomRow } from '@/ds/AddRoomRow/AddRoomRow'
import { CappedList } from '@/ds/CappedList/CappedList'
import { CollapsingHeader } from '@/ds/CollapsingHeader/CollapsingHeader'
import { FilterChips } from '@/ds/FilterChips/FilterChips'
import { IconAction } from '@/ds/IconAction/IconAction'
import { ListFooter } from '@/ds/ListFooter/ListFooter'
import { LiveStatus } from '@/ds/LiveStatus/LiveStatus'
import { MenuAction } from '@/ds/MenuAction/MenuAction'
import { RoomRow, roomAvatarSize } from '@/ds/RoomRow/RoomRow'
import {
  SectionTitle,
  type SectionTitleProps
} from '@/ds/SectionTitle/SectionTitle'
import { SidebarHeader } from '@/ds/SidebarHeader/SidebarHeader'
import { Stack } from '@/ds/Stack/Stack'
import { EditSquare } from '@/ds/icons'
import { UNFOLD } from '@/ds/motion'

import { ConfirmDialog } from './ConfirmDialog'
import { DoNotDisturbToggle } from './DoNotDisturbToggle'
import { InvitesSection } from './InvitesSection'
import { PersonAvatar } from './PersonAvatar'
import { PublicRoomsDialog } from './PublicRoomsDialog'
import { RoomListRow, type RoomListRowActions } from './RoomListRow'
import { RoomSelectionBar } from './RoomSelectionBar'
import { useToggleVoiceRoom, useVoiceCalls } from './VoiceRooms'
import { describeCallError } from './calls/useCall'
import { useChatApp } from './chatAppContext'
import { createHubPath, createPath } from './createPath'
import { useDisplayPreferences } from './displayPreferences'
import { foldedSpaceEntry } from './foldedSpaceUnread'
import { describeTyping } from './format'
import {
  chatKeys,
  chatViewQuery,
  contactSearchQuery,
  permissionsQuery,
  roomListQuery,
  roomListProgressQuery,
  syncStateQuery,
  TYPING_SETTLE_MS
} from './queries'
import { matchesRoom, roomLabel } from './rankRooms'
import { roomBadgeKind } from './roomBadgeKind'
import { describeTime, excerptAround } from './roomRowText'
import { readStringList, writeStringList } from './storedList'
import { showToast } from './toasts'
import { useCollapsingHeader } from './useCollapsingHeader'
import { typedContact, useGonePeers } from './useContactChoices'
import { folderEditPath, folderLabel, useFolders } from './useFolders'
import { useI18n } from './useI18n'
import { useKeptView } from './useKeptView'
import { useMyAssistantRoomId } from './useMyBot'
import { useOpenRoomInView } from './useOpenRoomInView'
import { useRoomDrafts } from './useRoomDrafts'

const isFolderView = (view: RoomListView): view is `folder:${string}` =>
  view.startsWith(FOLDER_VIEW)

/** How long the hierarchy of a space is kept before it is asked again. */
const SPACE_CHILDREN_STALE_MS = 60_000

/** The sections of the list that fold, by a key that is never translated. */
type FoldableSection = 'spaces' | 'channels' | 'directs' | 'low_priority'

/**
 * What the user folded, on this device: the ids of spaces, or the keys of
 * sections.
 */
function useFolded(
  name: typeof STORAGE_KEYS.foldedSpaces | typeof STORAGE_KEYS.foldedSections,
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

/**
 * « Folder created » on the way back from the page of a new folder (D326),
 * which says so in the state of the navigation. Said once per mount of the
 * list: a ref keeps the double run of StrictMode from saying it twice.
 */
function useFolderCreatedToast(folderCreated: string | undefined): void {
  const { t } = useI18n()
  const isSaid = useRef(false)
  useEffect(() => {
    if (folderCreated === undefined || isSaid.current) return
    isSaid.current = true
    showToast({ message: t('folders.created') })
  }, [folderCreated, t])
}

/**
 * What a folded section says is unread, in the shapes of a row: the number of
 * the main timelines of its rooms, their « @ » and the thread icon. Counted
 * rooms only: no grey count on a section.
 *
 * Used by: RoomList (the title of a section that folds).
 */
function sectionUnread(
  entries: readonly RoomListEntry[],
  t: ReturnType<typeof useI18n>['t']
): NonNullable<SectionTitleProps['unread']> {
  const total = computeTotalUnread(entries.map(entry => entry.unread))
  const { mainCount, hasThreadReplies } = splitShownUnread({
    unread: total,
    threadCount: entries.reduce(
      (sum, entry) => sum + (entry.threadCount ?? 0),
      0
    )
  })
  const hasMention = total.mentionCount > 0
  return {
    count: mainCount,
    hasMention,
    // « @ » says what waits, replies included
    label: t('rooms.unread', {
      smart_count: hasMention ? total.unreadCount : mainCount
    }),
    threadLabel: hasThreadReplies ? t('rooms.unreadThreads') : undefined
  }
}

export function RoomList(): ReactElement {
  const { t, lang } = useI18n()
  const { app, accountKey, userId } = useChatApp()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  // The direct room with the assistant: kept at the top of the list (D27)
  const assistantRoomId = useMyAssistantRoomId()
  const match = useMatch('/rooms/:roomId')
  // A broken escape in the address names no room (#1446)
  const selectedId = match?.params.roomId
    ? safeDecode(match.params.roomId)
    : null
  const [filter, setFilter] = useState('')
  // The list is drawn from the filter a render behind: typing stays smooth
  const deferredFilter = useDeferredValue(filter)
  const [isBrowsingPublic, setIsBrowsingPublic] = useState(false)
  const location = useLocation()
  const backState = location.state as { folderCreated?: string } | null
  // Back from « Create folder »: its chip chosen, and said (D326)
  const [view, setView] = useKeptView(accountKey, backState?.folderCreated)
  // Read again when a conversation gains or loses its draft (#1359)
  const draftOf = useRoomDrafts(selectedId)
  // The compact view of the settings: smaller avatars, tighter rows
  const display = useDisplayPreferences()
  const isDense = display.density === 'compact'
  // The selection mode (ORG-15): the ticked rooms, null when it is off, and
  // the last one ticked, from which a shift press ticks a range
  const [selected, setSelected] = useState<ReadonlySet<string> | null>(null)
  const [anchorId, setAnchorId] = useState<string | null>(null)
  // The pen opens the Create page, the folder the form of a Space (D187)
  const { pathname, search } = location
  const [folded, toggleFolded] = useFolded(
    STORAGE_KEYS.foldedSpaces,
    accountKey
  )
  const [foldedSections, toggleFoldedSection] = useFolded(
    STORAGE_KEYS.foldedSections,
    accountKey
  )
  const { data: entries = [] } = useQuery(roomListQuery(app, accountKey))
  // « All », then the folders, built-in or not, one chip each, in their
  // order (D238, D348, D354)
  const { folders, remove: removeFolder } = useFolders()
  const [folderToDelete, setFolderToDelete] = useState<ChatFolder>()
  useFolderCreatedToast(backState?.folderCreated)
  const [folderMenu, setFolderMenu] = useState<
    { folder: ChatFolder; anchor: HTMLElement; isContext: boolean } | undefined
  >()
  // The people in each voice room, and the press on its row (D61)
  const voiceCalls = useVoiceCalls(
    entries.filter(entry => entry.room.isVoice).map(entry => entry.room.id)
  )
  const voiceRoom = useToggleVoiceRoom()
  // The time to the room list, read by the perf e2e test: the first time
  // rooms are on screen in this page
  const hasRooms = entries.length > 0
  useEffect(() => {
    if (hasRooms) markOnce(START_MARKS.roomList)
  }, [hasRooms])
  const { data: syncState = 'initial' } = useQuery(
    syncStateQuery(app, accountKey)
  )
  // Ready, but the first rooms are not in the window yet: the skeleton stays
  const { data: progress } = useQuery(roomListProgressQuery(app, accountKey))
  const isSyncing =
    syncState === 'initial' || (progress?.shown === 0 && progress.total > 0)
  const hasMoreToLoad = hasRoomsLeftToLoad(progress)

  // A folder deleted, or a built-in hidden, gives way to « All »
  const shownView: RoomListView = folders.some(
    folder => folderView(folder) === view
  )
    ? view
    : 'all'
  const needle = normalizeForSearch(deferredFilter.trim())
  // A word closed with a space matches that whole word only (D392)
  const isWhole = isClosedQuery(deferredFilter)
  // The people of the directory a search finds, under the rooms (D147)
  const contactQuery = deferredFilter.trim()
  // The messages keep the trailing space: it closes the last word
  const messageQuery = deferredFilter.trimStart()
  // Asked of ToM once the typing rests (#1363)
  const { data: found = [] } = useQuery(
    contactSearchQuery(app, accountKey, contactQuery)
  )
  // D673: nobody whose account is gone
  const gonePeers = useGonePeers()
  const typed = typedContact(contactQuery)
  const contacts = (
    typed && !found.some(({ userId: id }) => id === typed.userId)
      ? [...found, typed]
      : found
  ).filter(({ userId: id }) => !gonePeers.has(id) && id !== userId)
  // The messages this device has read that hold the words (local index, D21),
  // asked once the user stops typing, at most 20 of them
  const [messageTerm, setMessageTerm] = useState('')
  useEffect(() => {
    const timer = setTimeout(() => {
      setMessageTerm(contactQuery.length >= 2 ? messageQuery : '')
    }, TYPING_SETTLE_MS)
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
  // The rooms the sync has not brought yet whose name matches come too, as
  // the user stops typing (D504)
  useEffect(() => {
    void app.rooms.searchAllRooms(messageTerm.trim())
  }, [app, messageTerm])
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
  // The contacts whose conversation is being made. Not `openContact.variables`:
  // it forgets a contact once another is pressed, and a second press on the
  // first would start a second conversation (D365)
  const [openingUserIds, setOpeningUserIds] = useState<ReadonlySet<string>>(
    () => new Set()
  )
  // A contact opens the direct conversation with them, made if need be.
  // Callbacks of useMutation, unlike those of `mutate`, run for every call,
  // so each contact is released when their own call ends
  const openContact = useMutation({
    mutationFn: async (userId: string) => {
      const result = await app.rooms.startDirectChat(userId, 'pointer')
      if (!result.ok) throw new Error(result.error)
      return result.roomId
    },
    onMutate: userId => {
      setOpeningUserIds(current => new Set(current).add(userId))
    },
    onSettled: (_roomId, _error, userId) => {
      setOpeningUserIds(current => {
        const next = new Set(current)
        next.delete(userId)
        return next
      })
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
  // The header stays out while a search, a selection or a message is shown
  const header = useCollapsingHeader(
    filter !== '' ||
      selected !== null ||
      joinPublic.isError ||
      joinPublic.data === null ||
      joinSubspace.isError ||
      openContact.isError ||
      !!voiceRoom.error
  )
  const assistantEntry = entries.find(
    entry => entry.room.id === assistantRoomId && matches(entry)
  )
  // « My notes (you) » comes right after the assistant, out of its section
  const notesEntry = entries.find(entry => entry.room.isNotes && matches(entry))
  const visible = entries.filter(
    entry =>
      matches(entry) &&
      entry.room.id !== assistantRoomId &&
      entry.room.id !== notesEntry?.room.id &&
      isInView(entry, shownView, entries, folders)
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
  const arranged = arrangeRooms(filed, needle === '')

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

  // The line under the name: who is typing, else the draft, else the space
  // of a favourite (D219). The draft is its text alone: RoomListRow adds the
  // label, so that its memo compares strings, not a new object every render
  const lineUnderName = (
    entry: RoomListEntry,
    parent?: RoomListEntry
  ): { detail?: string; draft?: string } => {
    const typing = describeTyping(
      entry.typing?.map(({ name }) => name) ?? [],
      t,
      entry.room.kind === 'direct'
    )
    if (typing) return { detail: typing }
    // The open room shows its draft in the composer: '' (useRoomDrafts)
    const draft = draftOf(entry.room.id)
    if (draft !== '') return { draft }
    return { detail: parent ? roomLabel(parent) : undefined }
  }

  // The same object on every render, calling the handlers of the last one:
  // a row of the list is drawn again only when what it shows changed
  const rowHandlers: Required<RoomListRowActions> = {
    open: (entry, voice) => {
      if (entry.room.isVoice === true) {
        voiceRoom.toggle(entry.room.id, voice?.isJoined === true)
      } else void navigate(`/rooms/${encodeURIComponent(entry.room.id)}`)
    },
    select,
    left: roomId => {
      if (selectedId === roomId) void navigate('/')
    },
    fold: (spaceId, isOpen) => {
      toggleFolded(spaceId)
      app.tracking.trackUiAction({
        name: 'space_folded',
        isFolded: isOpen,
        input: 'pointer'
      })
    },
    addTo: (spaceId, kind) => {
      void navigate(
        kind
          ? createPath(kind, pathname, { parent: spaceId })
          : createHubPath(pathname, spaceId)
      )
    },
    // The view the info panel reads (D162), from its cache when the room was
    // opened: the menu of a row asks for it when it opens
    shareLink: roomId =>
      queryClient
        .query({
          ...chatViewQuery(app, accountKey, roomId),
          staleTime: 'static'
        })
        .then(view =>
          view ? shareLinkOf(window.location.origin, view.info) : null
        )
  }
  const latestRowHandlers = useRef(rowHandlers)
  useLayoutEffect(() => {
    latestRowHandlers.current = rowHandlers
  })
  const [rowActions] = useState<RoomListRowActions>(() => ({
    open: (...args) => {
      latestRowHandlers.current.open(...args)
    },
    select: (...args) => {
      latestRowHandlers.current.select(...args)
    },
    left: (...args) => {
      latestRowHandlers.current.left(...args)
    },
    fold: (...args) => {
      latestRowHandlers.current.fold(...args)
    },
    addTo: (...args) => {
      latestRowHandlers.current.addTo(...args)
    },
    shareLink: roomId => latestRowHandlers.current.shareLink(roomId)
  }))

  const renderRow = (
    entry: RoomListEntry,
    depth: number,
    // The row of a space: its summary in place of a time (#3855)
    space: { isOpen?: boolean; roomCount?: number; canCreateIn?: boolean } = {},
    isAssistant = false,
    parent?: RoomListEntry
  ): ReactElement => (
    <RoomListRow
      key={entry.room.id}
      entry={entry}
      depth={depth}
      isDense={isDense}
      query={deferredFilter}
      time={
        space.roomCount === undefined
          ? describeTime(entry, lang, display.clock)
          : undefined
      }
      clock={display.clock}
      {...lineUnderName(entry, parent)}
      isSelected={entry.room.id === selectedId}
      isChecked={selected ? selected.has(entry.room.id) : undefined}
      isAssistant={isAssistant}
      isOpen={space.isOpen}
      roomCount={space.roomCount}
      canCreateIn={space.canCreateIn}
      voice={voiceCalls.get(entry.room.id)}
      actions={rowActions}
    />
  )
  // A space, then what it holds when it is open; a search opens them all
  // A folded space row counts its rooms (#865); the object stays the same
  // while the counts do, as RoomListRow is memoised
  const folds = useRef(
    new Map<string, { base: RoomListEntry; entry: RoomListEntry }>()
  )
  const foldedEntry = (node: SpaceNode<RoomListEntry>): RoomListEntry => {
    const next = foldedSpaceEntry<RoomListEntry>(node)
    const prev = folds.current.get(next.room.id)
    if (
      prev?.base === node.item &&
      prev.entry.unread.unreadCount === next.unread.unreadCount &&
      prev.entry.unread.mentionCount === next.unread.mentionCount &&
      prev.entry.unread.isMarkedUnread === next.unread.isMarkedUnread &&
      prev.entry.silentCount === next.silentCount &&
      prev.entry.threadCount === next.threadCount &&
      prev.entry.silentThreadCount === next.silentThreadCount
    )
      return prev.entry
    folds.current.set(next.room.id, { base: node.item, entry: next })
    return next
  }
  const renderSpace = (
    node: SpaceNode<RoomListEntry>,
    depth: number
  ): ReactNode[] => {
    const { id } = node.item.room
    const isOpen = needle !== '' || !folded.has(id)
    const joinable = joinableUnder(id)
    // A space shows its chevron only when it holds rooms: nothing to fold
    const canFold = node.children.length > 0 || joinable.length > 0
    // No card around a space (2026-11-29, reverses that of D852): its row is
    // a row of the list like any other
    return [
      renderRow(isOpen ? node.item : foldedEntry(node), depth, {
        isOpen: canFold ? isOpen : undefined,
        // Its joined rooms, a sub-space as one: the offers to join are not
        roomCount: node.children.length,
        // The menu offers it on a sub-space too: its rights are known
        canCreateIn: addableSpaces.has(id)
      }),
      // What it holds folds and unfolds under it (D34): an item of the list
      // that holds a list, gone from the page once folded
      <Collapse
        key={`under:${id}`}
        component="li"
        in={isOpen}
        {...UNFOLD}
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
              query={deferredFilter}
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
          {/* Where the « + » of the row was, for whoever may add a room to
              the space (`m.space.child`): never a refusal at the end (D822) */}
          {addableSpaces.has(id) ? (
            <AddRoomRow
              label={t('rooms.addRoom')}
              name={t('rooms.addRoomTo', { name: node.item.room.name || id })}
              depth={depth + 1}
              isDense={isDense}
              onClick={() => {
                rowActions.addTo(id)
              }}
            />
          ) : null}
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
  // One row of a category, however many rooms it holds: a page of the
  // category never parts a space from its channels
  const spaceRow = (node: SpaceNode<RoomListEntry>): ReactElement => (
    <Fragment key={node.item.room.id}>{renderSpace(node, 0)}</Fragment>
  )
  const favouriteRows = visible
    .filter(entry => entry.tag === 'favourite' && !entry.room.isSpace)
    .map(entry => renderRow(entry, 0))
  // A pinned space shows once, on top with its channels, not in the tree
  const pinnedSpaces = arranged.spaces.filter(
    node => node.item.tag === 'favourite'
  )
  const treeSpaces = arranged.spaces.filter(
    node => node.item.tag !== 'favourite'
  )
  const pinnedRows = [...favouriteRows, ...pinnedSpaces.map(spaceRow)]
  // A space sits where its most recent room would: an active channel does
  // not sink with a quiet space
  const placeOf = (node: SpaceNode<RoomListEntry>): number =>
    Math.min(...inSpace(node).map(entry => visible.indexOf(entry)))
  const selectedSpaceId = arranged.spaces.find(node =>
    inSpace(node).some(entry => entry.room.id === selectedId)
  )?.item.room.id
  useOpenRoomInView({
    selectedId,
    selectedSpaceId,
    entries,
    view: shownView,
    folders,
    showAll: () => {
      setView('all')
    }
  })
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
            // The rooms with new messages first; a channel of a space shows
            // there on its own row and stays under its space as well (#1591)
            {
              title: t('rooms.new'),
              rows: [
                ...arranged.channels,
                ...arranged.directs,
                ...arranged.spaces
                  .flatMap(inSpace)
                  .filter(
                    entry => !entry.room.isSpace && entry.tag !== 'favourite'
                  )
              ]
                .filter(isNew)
                .sort(
                  (first, then) =>
                    visible.indexOf(first) - visible.indexOf(then)
                )
                .map(entry => renderRow(entry, 0))
            },
            {
              title: t('rooms.spaces'),
              rows: treeSpaces.map(spaceRow),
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
          query={deferredFilter}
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
          // Only the contact being opened waits, the others stay usable (D365)
          isBusy={openingUserIds.has(contact.userId)}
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
    if (!isInView(entry, shownView, entries, folders)) return []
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
    deferredFilter.trim() === '' || shownView !== 'all'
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
          query={deferredFilter}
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
  // Rooms still to load may be the ones this view wants: not empty yet. A
  // search stays final, it reads the whole index.
  const isEmpty =
    canBeEmpty(needle, hasMoreToLoad) &&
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

  // Beside the scroller from 769 px up (its bar stays clear of the title and
  // the search, the keyboard never lands under it); first child of the
  // scroller below, where it folds as the list scrolls
  const headerBlock = (
    <CollapsingHeader
      data-testid="room-list-header"
      collapsed={header.collapsed}
      headerRef={header.headerRef}
      {...header.focusProps}
    >
      {/* The account is in the menu of the app bar, not here */}
      <SidebarHeader
        title={t('rooms.heading')}
        actions={
          <>
            <DoNotDisturbToggle />
            {/* Activity is the bell of the bottom bar, left of Chat (D654) */}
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
            // The name of a folder of the user stays out of its id (D404)
            ...(folder.builtin ? {} : { 'data-testid': 'room-view-folder' }),
            onContextMenu: (anchor: HTMLElement, isContext: boolean) => {
              setFolderMenu({ folder, anchor, isContext })
            }
          }))
        ]}
        value={shownView}
        onChange={value => {
          // The chosen folder pressed again lets go of it
          const next = value === shownView ? 'all' : value
          setView(next)
          app.tracking.trackUiAction({
            name: 'room_list_view_chosen',
            view: isFolderView(next) ? 'folder' : next,
            input: 'pointer'
          })
        }}
      />
      {selected ? (
        <RoomSelectionBar
          roomIds={[...selected]}
          spaceIds={entries
            .filter(entry => entry.room.isSpace && selected.has(entry.room.id))
            .map(entry => entry.room.id)}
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
          {describeCallError(voiceRoom.error, t)}
        </Alert>
      ) : null}
    </CollapsingHeader>
  )
  return (
    <>
      {isBrowsingPublic ? (
        <PublicRoomsDialog
          joinedIds={new Set(entries.map(entry => entry.room.id))}
          onClose={() => {
            setIsBrowsingPublic(false)
          }}
        />
      ) : null}
      {folderMenu ? (
        <Menu
          open
          anchorEl={folderMenu.anchor}
          // A right click: just there; from the « ⋮ » it keeps its motion (D633)
          transitionDuration={folderMenu.isContext ? 0 : undefined}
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
        data-testid="delete-folder-confirm"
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
          showToast({ message: t('folders.deleted') })
        }}
      />
      {header.isPhone ? null : headerBlock}
      <Stack
        grow
        scroll
        data-testid="room-list"
        scrollbarGutter="stable both-edges"
        barOnScroll
        onScroll={header.isPhone ? header.onScroll : undefined}
        onNearEnd={() => {
          void app.rooms.loadMoreRooms()
        }}
      >
        {header.isPhone ? headerBlock : null}
        {needle === '' ? <InvitesSection /> : null}
        {assistantEntry ? (
          <List disablePadding data-testid="assistant-room">
            {renderRow(assistantEntry, 0, undefined, true)}
          </List>
        ) : null}
        {notesEntry ? (
          <List disablePadding data-testid="notes-room">
            {renderRow(notesEntry, 0)}
          </List>
        ) : null}
        {isSyncing ? (
          <div data-testid="room-list-skeleton" aria-hidden>
            <ListSkeleton count={8} hasSecondary />
          </div>
        ) : null}
        {sections.map(({ title, rows, fold }) => {
          if (rows.length === 0) return null
          if (!title)
            // Right under the chips: their own padding is the gap
            return (
              <List key="all" disablePadding>
                {rows}
              </List>
            )
          // A category of the sections shows its first rooms, and the open one
          const list =
            display.roomOrder === 'sections' && needle === '' ? (
              <CappedList
                rows={rows}
                keepRows={
                  rows.findIndex(
                    row =>
                      isValidElement(row) &&
                      (row.key === selectedId || row.key === selectedSpaceId)
                  ) + 1
                }
                labels={{
                  more: t('roomLine.showMore'),
                  less: t('roomLine.showLess')
                }}
              />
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
          return (
            <Fragment key={title}>
              <SectionTitle
                expander={expander}
                unread={sectionUnread(fold.entries, t)}
              >
                {title}
              </SectionTitle>
              {/* A block of its own: in the scrolling column the Collapse
                    (overflow hidden) would shrink and its rooms spill over the next title */}
              <div>
                <Collapse in={expander.isOpen} {...UNFOLD} unmountOnExit>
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
        {/* After the lists: a list holds list items only. Past the rooms the
            list loads by itself, 80 % of the scroll or this line in view
            loads the next ones, in every view */}
        {!isSyncing && progress && hasMoreToLoad ? (
          <ListFooter
            data-testid="room-list-more"
            text={t('rooms.loadingMore', {
              smart_count: progress.total - progress.shown
            })}
            onVisible={() => void app.rooms.loadMoreRooms()}
          />
        ) : null}
        {!isSyncing && isEmpty ? (
          <Stack padding={2}>
            <Typography variant="body2" color="text.secondary">
              {emptyText}
            </Typography>
          </Stack>
        ) : null}
      </Stack>
    </>
  )
}
