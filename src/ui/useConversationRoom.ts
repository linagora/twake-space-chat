import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { useEffect } from 'react'
import { useSearchParams } from 'react-router'

import { type RoomListEntry } from '@/application/ports/RoomListCache'
import { type ChatView } from '@/application/useCases/fetchChatView'
import { type TimelineUnread } from '@/application/useCases/readRoomUnread'
import {
  shownTimelineOf,
  timelineHeadOf,
  type TimelineHead
} from '@/domain/conversationParts'
import {
  isAwaitingRoom,
  isCardInlineIn,
  isDirectRoom,
  isLandingRoom,
  mayPostIn,
  peerStateOf,
  roomNameOf
} from '@/domain/conversationView'
import { type Message } from '@/domain/message'
import { shownUnreadCount } from '@/domain/readState'
import { type Room } from '@/domain/room'
import { type ArchivedRoom } from '@/domain/roomArchive'
import { type RoomLine } from '@/domain/roomLine'
import {
  type RoomMemberDetail,
  type RoomPermissions,
  type RoomPreview
} from '@/domain/roomManagement'

import { useChatApp } from './chatAppContext'
import {
  archiveQuery,
  chatViewQuery,
  ignoredUsersQuery,
  membersQuery,
  permissionsQuery,
  roomListQuery,
  roomPreviewQuery,
  syncStateQuery,
  timelineUnreadQuery
} from './queries'
import { markRoomOpenShown } from './roomOpenTiming'
import { useI18n } from './useI18n'
import { useLatchAfter } from './useLatchAfter'
import { usePresenceText, useStatus } from './useStatus'

/**
 * How long a room may take to arrive, once the first sync is done, before it
 * is called unknown: one outside the first page of the list comes by its own
 * subscription.
 */
const SETTLE_MS = 4000
/** How long the conversation may load before it says something is wrong. */
const LOADING_TIMEOUT_MS = 30_000

interface RoomSources {
  /** The room as read: undefined until it is, null when it is not there. */
  view: ChatView | null | undefined
  isPending: boolean
  /** The view of a new anchor is on its way: the previous one shows meanwhile. */
  isJumping: boolean
  isSyncReady: boolean
  /** The room had time to arrive once the first sync was done. */
  isSettled: boolean
  /** The servers of the link (`?via=`), through which it is previewed. */
  via: string[]
  preview: RoomPreview | null | undefined
  /** A room the user is not in, its preview read. */
  isOutside: boolean
  archivedRoom: ArchivedRoom | undefined
  /** The row of the room in the list. */
  listed: RoomListEntry | undefined
}

interface RoomUnread {
  /**
   * The count the row of the room shows; one for a room only marked unread,
   * whose row shows a dot (D615).
   */
  unread: number
  timelineUnread: TimelineUnread | null | undefined
  isUnreadKnown: boolean
  mainUnread: number
}

interface RoomRules {
  replacedBy: string | null
  predecessor: string | null
  isLanding: boolean
  mayPost: boolean
  isDirect: boolean
  isBroadcast: boolean
}

interface People {
  members: readonly RoomMemberDetail[]
  peer: RoomMemberDetail | undefined
  peerId: string | null
  isPeerBlocked: boolean
  isPeerGone: boolean
  peerStatus: string | null
  peerPresence: string | null
}

interface RoomTimeline {
  messages: readonly Message[]
  isWaiting: boolean
  isCardInline: boolean
  /** What the timeline lists (`shownTimelineOf`), before the window of `useTimelineHistory`. */
  shown: {
    messages: readonly Message[]
    lines: readonly RoomLine[] | undefined
  }
  head: TimelineHead
}

/** The conversation pane's view of its room (`useConversationRoom`). */
export interface ConversationRoom
  extends RoomSources, RoomUnread, RoomRules, People, RoomTimeline {
  permissions: RoomPermissions | undefined
  listedRoom: Room | undefined
  /** The name of the room, or a wait: never an empty heading. */
  title: string
}

/**
 * Everything the conversation pane knows of its room: the room as read, its
 * row of the list, its preview or archive when the user is not in it, the
 * unread counts, the permissions, the other person of a direct message, and
 * the rules of `domain/conversationView` and `domain/conversationParts`
 * applied to them.
 *
 * How it works: reads each source with TanStack Query (the same queries, in
 * the same order, as when ChatPane read them itself) and derives the flags
 * during render, as plain values (no state, no Effect, but the two kept:
 * syncing the open room in full, and timing its first paint).
 *
 * Used by: ChatPane.
 */
export function useConversationRoom(
  roomId: string,
  isEmbedded: boolean,
  /** The message far back the view is around (a jump), null: the latest. */
  anchorEventId: string | null = null
): ConversationRoom {
  const sources = useRoomSources(roomId, anchorEventId)
  const unread = useRoomUnread(roomId, sources.listed, sources.isSyncReady)
  const { app, accountKey } = useChatApp()
  // A broadcast room: only those of the level it asks may post, the others
  // get no field the server would refuse (403)
  const { data: permissions } = useQuery(
    permissionsQuery(app, accountKey, roomId)
  )
  const listedRoom = sources.listed?.room
  const rules = roomRulesOf(sources.view, listedRoom, isEmbedded, permissions)
  const people = usePeople(roomId, listedRoom, rules)
  const timeline = useRoomTimeline(roomId, sources, rules)
  // The open room is synced in full, even outside the room list window
  useEffect(() => {
    void app.rooms.openRoom(roomId, 'pointer')
  }, [app, roomId])
  // The name of the list, then a wait, until the room is read
  const title = useTitle(sources, listedRoom, people.isPeerGone)
  return {
    ...sources,
    ...unread,
    permissions,
    listedRoom,
    ...rules,
    ...people,
    ...timeline,
    title
  }
}

function useRoomSources(
  roomId: string,
  anchorEventId: string | null
): RoomSources {
  const { app, accountKey } = useChatApp()
  // A jump keeps the messages shown until those around the message come:
  // the timeline, its header and the composer stay in place meanwhile
  const {
    data: view,
    isPending,
    isPlaceholderData
  } = useQuery({
    ...chatViewQuery(app, accountKey, roomId, anchorEventId ?? undefined),
    placeholderData: keepPreviousData
  })
  const { data: syncState = 'initial' } = useQuery(
    syncStateQuery(app, accountKey)
  )
  // A slow first sync is no unknown room: the wait starts once it is done
  const isSyncReady = syncState === 'ready'
  const isSettled = useLatchAfter(isSyncReady, SETTLE_MS)
  const { data: rooms } = useQuery(roomListQuery(app, accountKey))
  // A room the user is not in, maybe of another server: its preview at once,
  // asked through the servers of the link, without waiting for the sync
  const [searchParams] = useSearchParams()
  const via = searchParams.getAll('via')
  const { data: preview } = useQuery({
    ...roomPreviewQuery(app, accountKey, roomId, via),
    enabled: view === null
  })
  // A room that is gone: the archive may say the user was banned from it. It
  // is written after the sync, so read again until it shows (a local read),
  // ten times at most: a room that never was is not in it
  const { data: archived } = useQuery({
    ...archiveQuery(app, accountKey),
    enabled: view === null,
    refetchInterval: query =>
      query.state.dataUpdateCount >= 10 ||
      query.state.data?.some(entry => entry.roomId === roomId)
        ? false
        : 1000
  })
  return {
    view,
    isPending,
    isJumping: isPlaceholderData,
    isSyncReady,
    isSettled,
    via,
    preview,
    isOutside: view === null && preview?.isJoined === false,
    archivedRoom: archived?.find(entry => entry.roomId === roomId),
    listed: rooms?.find(entry => entry.room.id === roomId)
  }
}

function useRoomUnread(
  roomId: string,
  listed: RoomSources['listed'],
  isSyncReady: boolean
): RoomUnread {
  const { app, accountKey } = useChatApp()
  // Read from the room itself: the list stays empty until the first sync (D518),
  // and its count holds the threads, which the timeline does not show
  const { data: timelineUnread } = useQuery({
    ...timelineUnreadQuery(app, accountKey, roomId),
    enabled: isSyncReady
  })
  return {
    // Marked unread by hand counts one here: the landing of a space reads
    // the room as it opens, which drops the mark (D615)
    unread:
      shownUnreadCount(listed) ||
      Number(listed?.unread.isMarkedUnread === true),
    timelineUnread,
    isUnreadKnown: isSyncReady && Boolean(timelineUnread),
    mainUnread: timelineUnread?.main ?? 0
  }
}

function roomRulesOf(
  view: ChatView | null | undefined,
  room: Room | undefined,
  isEmbedded: boolean,
  permissions: RoomPermissions | undefined
): RoomRules {
  // An upgraded room is read-only: the new one takes over
  const replacedBy = view?.info.replacedBy ?? null
  // A space is no conversation: its channels are (D170). Inside Twake Space
  // the page still shows it while the space has no General room (D129)
  const isLanding = isLandingRoom(room, isEmbedded)
  return {
    replacedBy,
    // A room created by an upgrade links back to the history of the old one
    predecessor: view?.info.predecessor ?? null,
    isLanding,
    // Nothing to write in a room the user is not in (D166)
    mayPost: mayPostIn({
      hasView: view !== null,
      isLanding,
      replacedBy,
      room,
      ownPowerLevel: permissions?.ownPowerLevel
    }),
    // Between two people, the header says the status of the other (D54)
    // A chat the user deleted is out of the list: the info still says it
    isDirect: isDirectRoom(room, view?.info.directUserId),
    // An empty broadcast channel invites its followers (members not offered)
    isBroadcast: room?.kind === 'broadcast'
  }
}

function usePeople(
  roomId: string,
  room: Room | undefined,
  { isDirect, isBroadcast }: RoomRules
): People {
  const { app, accountKey, userId: ownUserId } = useChatApp()
  const { data: members = [], isSuccess: hasMembers } = useQuery({
    ...membersQuery(app, accountKey, roomId),
    enabled: isDirect || isBroadcast || room?.isEncrypted === true
  })
  // A blocked person: the composer gives way to « Unblock user » (D186)
  const { data: ignoredUsers = [] } = useQuery(
    ignoredUsersQuery(app, accountKey)
  )
  const peerState = peerStateOf({
    isDirect,
    members,
    hasMembers,
    ownUserId,
    ignoredUsers
  })
  return {
    members,
    ...peerState,
    // The person of the open direct message is in focus: read as a
    // priority (#1297)
    peerStatus: useStatus(peerState.peerId, true),
    peerPresence: usePresenceText(peerState.peerId, true)
  }
}

function useRoomTimeline(
  roomId: string,
  sources: RoomSources,
  { isLanding, predecessor }: RoomRules
): RoomTimeline {
  const { view } = sources
  const messages = view?.messages ?? []
  // The room has not come yet, or its messages: no empty state meanwhile; a
  // room the user is not in waits for nothing, even the first sync
  const isWaiting = isAwaitingRoom({
    isOutside: sources.isOutside,
    isPending: sources.isPending,
    hasRoom: Boolean(view),
    isSettled: sources.isSettled,
    messageCount: messages.length,
    isSyncReady: sources.isSyncReady,
    isLanding
  })
  // The first message, or the empty state, is on screen
  useEffect(() => {
    if (!isWaiting) markRoomOpenShown(roomId)
  }, [isWaiting, roomId])
  const hasTimedOut = useLatchAfter(isWaiting, LOADING_TIMEOUT_MS)
  return {
    messages,
    isWaiting,
    // Created, joined…, or the link to the older room: the card of an empty
    // conversation goes in the flow under them, near the composer, never over
    // them (D586). With nothing in the timeline it stays centred over it
    isCardInline: isCardInlineIn(view?.lines.length ?? 0, predecessor !== null),
    shown: shownTimelineOf(messages, view?.lines, isLanding),
    head: timelineHeadOf({
      isLanding,
      history: view
        ? {
            hasOlderMessages: view.hasOlderMessages,
            deletedBefore: view.deletedBefore,
            messageCount: view.messages.length
          }
        : null,
      predecessor,
      isAbsent: view === null,
      isSettled: sources.isSettled,
      isOutside: sources.isOutside,
      isWaiting,
      hasTimedOut
    })
  }
}

function useTitle(
  sources: RoomSources,
  room: Room | undefined,
  isPeerGone: boolean
): string {
  const { t } = useI18n()
  const { view, archivedRoom, preview } = sources
  const name = roomNameOf([view?.info, room, archivedRoom, preview])
  if (name === undefined) return t('common.loading')
  // A deactivated peer: say what is left of the person
  return isPeerGone ? t('rooms.discussionWith', { name }) : name
}
