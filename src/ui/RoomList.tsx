import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Fragment,
  useEffect,
  useState,
  type ReactElement,
  type ReactNode
} from 'react'
import { useMatch, useNavigate } from 'react-router'

import { Ai, Bell, Icon, Pen, Plus } from '@linagora/twake-icons'
import {
  Alert,
  Collapse,
  List,
  ListSkeleton,
  Typography
} from '@linagora/twake-mui'

import { type RoomListEntry } from '@/application/useCases/fetchRoomList'
import { type NotificationLevel } from '@/domain/notifications'
import { computeTotalUnread, isUnread } from '@/domain/readState'
import { arrangeRooms, type SpaceNode } from '@/domain/spaceTree'
import { FilterChips } from '@/ds/FilterChips/FilterChips'
import {
  FloatingAction,
  FloatingActionSpacer
} from '@/ds/FloatingAction/FloatingAction'
import { IconAction } from '@/ds/IconAction/IconAction'
import { LiveStatus } from '@/ds/LiveStatus/LiveStatus'
import { RoomRow, type RoomRowProps } from '@/ds/RoomRow/RoomRow'
import { SearchField } from '@/ds/SearchField/SearchField'
import {
  SectionTitle,
  type SectionTitleProps
} from '@/ds/SectionTitle/SectionTitle'
import { Stack } from '@/ds/Stack/Stack'
import { EASE_OUT } from '@/ds/motion'

import { CreateRoomDialog } from './CreateRoomDialog'
import { InvitesSection } from './InvitesSection'
import { PersonAvatar } from './PersonAvatar'
import { QuickSwitcher } from './QuickSwitcher'
import { RoomOrderMenu } from './RoomOrderMenu'
import { RoomRowMenu } from './RoomRowMenu'
import { RoomThreads } from './RoomThreads'
import {
  useToggleVoiceRoom,
  useVoiceCalls,
  VoiceParticipants
} from './VoiceRooms'
import { useChatApp } from './chatAppContext'
import { useDisplayPreferences } from './displayPreferences'
import { draftKey, readDraft, useDraftsVersion } from './drafts'
import { roomListQuery, syncStateQuery } from './queries'
import { describeLastMessage, describeTime } from './roomRowText'
import { useI18n } from './useI18n'
import {
  assistantRoomKey,
  myBotKey,
  useMyAssistantRoomId,
  useMyBotAnswer
} from './useMyBot'

type RoomListView = 'all' | 'unread' | 'favourites' | 'directs'

const VIEWS: readonly [RoomListView, string][] = [
  ['all', 'rooms.viewAll'],
  ['unread', 'rooms.viewUnread'],
  ['favourites', 'rooms.viewFavourites'],
  ['directs', 'rooms.viewDirects']
]

function isInView(
  entry: RoomListEntry,
  view: RoomListView,
  selectedId: string | null
): boolean {
  switch (view) {
    case 'all':
      return true
    // The open room stays while it is read, as Slack keeps it
    case 'unread':
      return isUnread(entry.unread) || entry.room.id === selectedId
    case 'favourites':
      return entry.tag === 'favourite'
    case 'directs':
      return entry.room.kind === 'direct'
  }
}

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
type FoldableSection = 'invites' | 'spaces' | 'directs' | 'low_priority'

/**
 * What the user folded, on this device: the ids of spaces, or the keys of
 * sections.
 */
function useFolded(
  key: 'twake-chat.folded-spaces' | 'twake-chat.folded-sections'
): [ReadonlySet<string>, (id: string) => void] {
  const [folded, setFolded] = useState<ReadonlySet<string>>(() => {
    try {
      const stored: unknown = JSON.parse(localStorage.getItem(key) ?? '[]')
      return new Set(
        Array.isArray(stored)
          ? stored.filter((id): id is string => typeof id === 'string')
          : []
      )
    } catch {
      return new Set()
    }
  })
  const toggle = (id: string): void => {
    const next = new Set(folded)
    if (!next.delete(id)) next.add(id)
    setFolded(next)
    try {
      localStorage.setItem(key, JSON.stringify([...next]))
    } catch {
      // Kept for this page only
    }
  }
  return [folded, toggle]
}

export function RoomList(): ReactElement {
  const { t, lang } = useI18n()
  const { app, accountKey } = useChatApp()
  const navigate = useNavigate()
  const myBotAnswer = useMyBotAnswer()
  const myBot = myBotAnswer === 'recovery_needed' ? null : myBotAnswer
  const queryClient = useQueryClient()
  // The direct room with the assistant: kept at the top of the list (D27)
  const assistantRoomId = useMyAssistantRoomId()
  // The direct room with the assistant of the user (D27): opened in place
  const openAssistant = useMutation({
    mutationFn: async () => {
      const result = await app.openMyAssistant?.('pointer')
      if (!result?.ok) throw new Error(result?.error ?? 'no_assistant')
      return result.roomId
    },
    onSuccess: roomId => {
      queryClient.setQueryData(assistantRoomKey(accountKey), roomId)
      void navigate(`/rooms/${encodeURIComponent(roomId)}`)
    }
  })
  // The agent lost the identity of the assistant: only its owner asks it back
  const recoverAssistant = useMutation({
    mutationFn: async () => {
      if (!(await app.recoverMyAssistant?.())) throw new Error('refused')
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: myBotKey(accountKey) })
    }
  })
  const match = useMatch('/rooms/:roomId')
  const selectedId = match?.params.roomId
    ? decodeURIComponent(match.params.roomId)
    : null
  const isActivity = useMatch('/activity') !== null
  const [filter, setFilter] = useState('')
  const [view, setView] = useState<RoomListView>('all')
  // Read again when a conversation gains or loses its draft
  useDraftsVersion()
  // The reduced view of the settings: names and unread counts only
  const display = useDisplayPreferences()
  const isDense = display.density === 'compact'
  const [isCreating, setIsCreating] = useState(false)
  // The « + » of a space: the dialog opens with it as the parent
  const [creatingIn, setCreatingIn] = useState<string | null>(null)
  const [folded, toggleFolded] = useFolded('twake-chat.folded-spaces')
  const [foldedSections, toggleFoldedSection] = useFolded(
    'twake-chat.folded-sections'
  )
  const { data: entries = [] } = useQuery(roomListQuery(app, accountKey))
  // The people in each voice room, and the press on its row (D61)
  const voiceCalls = useVoiceCalls(
    entries.filter(entry => entry.room.isVoice).map(entry => entry.room.id)
  )
  const voiceRoom = useToggleVoiceRoom()
  // The time to the room list, read by the perf e2e test: the first time
  // rooms are on screen in this page
  const hasRooms = entries.length > 0
  useEffect(() => {
    if (hasRooms && performance.getEntriesByName(ROOM_LIST_MARK).length === 0) {
      performance.mark(ROOM_LIST_MARK)
    }
  }, [hasRooms])
  const mentionCount = computeTotalUnread(
    entries.map(entry => entry.unread)
  ).mentionCount
  const { data: syncState = 'initial' } = useQuery(
    syncStateQuery(app, accountKey)
  )
  const isSyncing = syncState === 'initial'

  const needle = filter.trim().toLowerCase()
  const matches = (entry: RoomListEntry): boolean =>
    (entry.room.name || entry.room.id).toLowerCase().includes(needle)
  const assistantEntry = entries.find(
    entry => entry.room.id === assistantRoomId && matches(entry)
  )
  const visible = entries.filter(
    entry =>
      matches(entry) &&
      entry.room.id !== assistantRoomId &&
      isInView(entry, view, selectedId)
  )
  // Favourites on top, low priority at the bottom; the rest by kind, each
  // channel and sub-space under its space (D2b). A favourite that lives in
  // a space stays in its space too: the space keeps all its channels
  const filed = visible.filter(
    entry =>
      !entry.tag ||
      (entry.tag === 'favourite' && entry.room.parentSpaceIds.length > 0)
  )
  const arranged = arrangeRooms(filed)

  const draftOf = (roomId: string): string | undefined => {
    // The open room shows its draft in the composer
    const draft = roomId === selectedId ? '' : readDraft(draftKey(roomId))
    return draft === '' ? undefined : t('rooms.draft', { text: draft })
  }

  const renderRow = (
    entry: RoomListEntry,
    lastAt: readonly boolean[],
    expander?: RoomRowProps['expander'],
    action?: ReactNode,
    isAssistant = false
  ): ReactElement => {
    // A voice room: its row joins and leaves the call, and shows who is in it
    const isVoice = entry.room.isVoice === true
    const voice = voiceCalls.get(entry.room.id)
    return (
      // The room, then the threads the user takes part in, under it
      <Fragment key={entry.room.id}>
        <RoomRow
          data-testid="room-row"
          name={entry.room.name || entry.room.id}
          query={filter}
          time={describeTime(entry, lang)}
          isDense={isDense}
          {...describeLastMessage(entry, t)}
          mutedLabel={describeMute(entry, t)}
          unreadCount={entry.unread.unreadCount}
          hasMention={entry.unread.mentionCount > 0}
          unreadLabel={t('rooms.unread', {
            smart_count: entry.unread.unreadCount
          })}
          isSelected={entry.room.id === selectedId}
          isGroup={entry.room.kind !== 'direct' && !entry.room.isSpace}
          isShimmering={isAssistant}
          avatar={
            isAssistant ? (
              <PersonAvatar
                name={entry.room.name || entry.room.id}
                mxcUrl={null}
                size={32}
                isAssistant
              />
            ) : undefined
          }
          menu={<RoomRowMenu entry={entry} />}
          action={action}
          detail={draftOf(entry.room.id)}
          lastAt={lastAt}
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
            if (isVoice)
              voiceRoom.toggle(entry.room.id, voice?.isJoined === true)
            else void navigate(`/rooms/${encodeURIComponent(entry.room.id)}`)
          }}
        />
        <RoomThreads
          roomId={entry.room.id}
          lastAt={lastAt}
          isRoomOpen={entry.room.id === selectedId}
        />
      </Fragment>
    )
  }
  // A space, then what it holds when it is open; a search opens them all
  const renderSpace = (
    node: SpaceNode<RoomListEntry>,
    lastAt: readonly boolean[]
  ): ReactNode[] => {
    const depth = lastAt.length
    const { id, name } = node.item.room
    const isOpen = needle !== '' || !folded.has(id)
    // A space shows its chevron only when it holds rooms: nothing to fold
    const canFold = node.children.length > 0
    return [
      renderRow(
        node.item,
        lastAt,
        canFold
          ? {
              isOpen,
              label: t(isOpen ? 'rooms.fold' : 'rooms.unfold', {
                name: name || id
              }),
              onToggle: () => {
                toggleFolded(id)
                app.trackUiAction({
                  name: 'space_folded',
                  isFolded: isOpen,
                  input: 'pointer'
                })
              }
            }
          : undefined,
        // A subspace of a space at the top, left of its menu
        depth === 0 ? (
          <IconAction
            size="small"
            label={t('rooms.addSubspaceTo', { name: name || id })}
            tooltip={t('rooms.addSubspace')}
            data-testid="add-subspace"
            onClick={() => {
              setCreatingIn(id)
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
          {node.children.flatMap((child, index, all) => {
            const at = [...lastAt, index === all.length - 1]
            return child.item.room.isSpace
              ? renderSpace(child, at)
              : [renderRow(child.item, at)]
          })}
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
        app.trackUiAction({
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
  const sections: {
    title: string
    rows: ReactNode[]
    /** A section that folds, with its rooms: their unread count shows then */
    fold?: { section: FoldableSection; entries: readonly RoomListEntry[] }
  }[] =
    // Most recent first: one list, whatever the kind of each room
    display.roomOrder === 'recent'
      ? [
          {
            title: t('rooms.recent'),
            rows: visible.map(entry => renderRow(entry, []))
          }
        ]
      : [
          {
            title: t('rooms.favourites'),
            rows: visible
              .filter(entry => entry.tag === 'favourite')
              .map(entry => renderRow(entry, []))
          },
          {
            title: t('rooms.spaces'),
            rows: arranged.spaces.flatMap(node => renderSpace(node, [])),
            fold: {
              section: 'spaces',
              entries: arranged.spaces.flatMap(inSpace)
            }
          },
          {
            title: t('rooms.channels'),
            rows: arranged.channels.map(entry => renderRow(entry, []))
          },
          {
            title: t('rooms.directs'),
            rows: arranged.directs.map(entry => renderRow(entry, [])),
            fold: { section: 'directs', entries: arranged.directs }
          },
          {
            title: t('rooms.lowPriority'),
            rows: lowPriority.map(entry => renderRow(entry, [])),
            fold: { section: 'low_priority', entries: lowPriority }
          }
        ]

  return (
    <>
      <Stack direction="row" align="center" gap={1} paddingX={2} paddingY={1.5}>
        {/* The account is in the menu of the app bar, not here */}
        <Stack grow>
          <Typography variant="h4" component="h1" noWrap>
            {t('frame.discussions')}
          </Typography>
        </Stack>
        <RoomOrderMenu />
        {myBot && app.openMyAssistant ? (
          <IconAction
            size="xsmall"
            label={t('assistant.open')}
            data-testid="open-assistant"
            disabled={openAssistant.isPending}
            onClick={() => {
              openAssistant.mutate()
            }}
          >
            <Icon icon={Ai} size={32} />
          </IconAction>
        ) : null}
        {myBotAnswer === 'recovery_needed' && app.recoverMyAssistant ? (
          <IconAction
            size="xsmall"
            label={t(
              recoverAssistant.isError
                ? 'assistant.recoverFailed'
                : 'assistant.recover'
            )}
            data-testid="recover-assistant"
            disabled={recoverAssistant.isPending}
            onClick={() => {
              recoverAssistant.mutate()
            }}
          >
            <Icon icon={Ai} size={32} />
          </IconAction>
        ) : null}
      </Stack>
      <Stack paddingX={2} paddingY={0.5}>
        <SearchField
          size="small"
          placeholder={t('rooms.search')}
          value={filter}
          onChange={event => {
            // Once per search, never the text typed
            if (filter === '' && event.target.value !== '') {
              app.trackUiAction({
                name: 'room_list_filtered',
                input: 'keyboard'
              })
            }
            setFilter(event.target.value)
          }}
          onClear={() => {
            setFilter('')
          }}
        />
      </Stack>
      <FilterChips
        label={t('rooms.views')}
        data-testid="room-view"
        options={VIEWS.map(([value, label]) => ({ value, label: t(label) }))}
        value={view}
        onChange={value => {
          setView(value)
          app.trackUiAction({
            name: 'room_list_view_chosen',
            view: value,
            input: 'pointer'
          })
        }}
      />
      {voiceRoom.error ? (
        <Alert severity="error" role="alert" data-testid="voice-room-error">
          {t(`call.error.${voiceRoom.error}`)}
        </Alert>
      ) : null}
      {/* The button to start a conversation floats over the end of the list */}
      <FloatingAction
        label={t('create.title')}
        icon={<Icon icon={Pen} size={18} />}
        data-testid="create-room"
        onClick={() => {
          setIsCreating(true)
        }}
      >
        <Stack
          grow
          scroll
          data-testid="room-list"
          onNearEnd={() => {
            // ponytail: the other views filter the rooms synced so far; a
            // favourite past the window shows once All has scrolled to it
            // (a sliding sync list filtered by tag if users miss some)
            if (needle === '' && view === 'all') void app.loadMoreRooms()
          }}
        >
          <List dense>
            <RoomRow
              data-testid="open-activity"
              name={t('activity.title')}
              avatar={<Icon icon={Bell} size={20} />}
              isCompact
              unreadCount={0}
              hasMention={mentionCount > 0}
              unreadLabel={t('activity.mentionCount', {
                smart_count: mentionCount
              })}
              isSelected={isActivity}
              onOpen={() => {
                void navigate('/activity')
              }}
            />
          </List>
          {assistantEntry ? (
            <List dense data-testid="assistant-room">
              {renderRow(assistantEntry, [], undefined, undefined, true)}
            </List>
          ) : null}
          <InvitesSection expander={sectionExpander('invites')} />
          {isSyncing && entries.length === 0 ? (
            <ListSkeleton count={8} />
          ) : null}
          {sections.map(({ title, rows, fold }) => {
            if (rows.length === 0) return null
            if (!fold) {
              return (
                <Fragment key={title}>
                  <SectionTitle>{title}</SectionTitle>
                  <List dense>{rows}</List>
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
                    <List dense>{rows}</List>
                  </Collapse>
                </div>
              </Fragment>
            )
          })}
          {/* Said when a filter or a search leaves nothing (WCAG 4.1.3) */}
          <LiveStatus
            text={
              !isSyncing && visible.length === 0
                ? view === 'all'
                  ? t('rooms.empty')
                  : t('rooms.emptyView')
                : ''
            }
          />
          {!isSyncing && visible.length === 0 ? (
            <Stack padding={2}>
              <Typography variant="body2" color="text.secondary">
                {view === 'all' ? t('rooms.empty') : t('rooms.emptyView')}
              </Typography>
            </Stack>
          ) : null}
          {/* The last conversation scrolls clear of the floating button */}
          <FloatingActionSpacer />
        </Stack>
      </FloatingAction>
      <QuickSwitcher />
      {isCreating ? (
        <CreateRoomDialog
          open
          onClose={() => {
            setIsCreating(false)
          }}
        />
      ) : null}
      {creatingIn ? (
        <CreateRoomDialog
          open
          initialMode="space"
          parentSpaceId={creatingIn}
          onClose={() => {
            setCreatingIn(null)
          }}
        />
      ) : null}
    </>
  )
}
