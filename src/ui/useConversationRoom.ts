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
import { useCreatedRoomComing } from './create/useCreateNavigation'
import {
  archivePollOf,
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

const SETTLE_MS = 4000
const LOADING_TIMEOUT_MS = 30_000

interface RoomSources {
  view: ChatView | null | undefined
  isPending: boolean
  isJumping: boolean
  isSyncReady: boolean
  isSettled: boolean
  via: string[]
  preview: RoomPreview | null | undefined
  isOutside: boolean
  archivedRoom: ArchivedRoom | undefined
  listed: RoomListEntry | undefined
}

interface RoomUnread {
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
  shown: {
    messages: readonly Message[]
    lines: readonly RoomLine[] | undefined
  }
  head: TimelineHead
}

export interface ConversationRoom
  extends RoomSources, RoomUnread, RoomRules, People, RoomTimeline {
  permissions: RoomPermissions | undefined
  listedRoom: Room | undefined
  title: string
}

export function useConversationRoom(
  roomId: string,
  isEmbedded: boolean,
  anchorEventId: string | null = null
): ConversationRoom {
  const sources = useRoomSources(roomId, anchorEventId)
  const unread = useRoomUnread(roomId, sources.listed, sources.isSyncReady)
  const { app, accountKey } = useChatApp()
  const { data: permissions } = useQuery(
    permissionsQuery(app, accountKey, roomId)
  )
  const listedRoom = sources.listed?.room
  const rules = roomRulesOf(sources.view, listedRoom, isEmbedded, permissions)
  const people = usePeople(roomId, listedRoom, rules)
  const timeline = useRoomTimeline(roomId, sources, rules)
  useEffect(() => {
    void app.rooms.openRoom(roomId, 'pointer')
  }, [app, roomId])
  const title = useTitle({ ...sources, roomId }, listedRoom, people.isPeerGone)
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
  const isSyncReady = syncState === 'ready'
  const isSettled = useLatchAfter(isSyncReady, SETTLE_MS)
  const { data: rooms } = useQuery(roomListQuery(app, accountKey))
  const [searchParams] = useSearchParams()
  const via = searchParams.getAll('via')
  const isComing = useCreatedRoomComing(roomId, isSettled)
  const isAbsent = view === null && !isComing
  const { data: preview } = useQuery({
    ...roomPreviewQuery(app, accountKey, roomId, via),
    enabled: isAbsent
  })
  const { data: archived } = useQuery({
    ...archiveQuery(app, accountKey),
    enabled: isAbsent,
    refetchInterval: archivePollOf(roomId)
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
  const { data: timelineUnread } = useQuery({
    ...timelineUnreadQuery(app, accountKey, roomId),
    enabled: isSyncReady
  })
  return {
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
  const replacedBy = view?.info.replacedBy ?? null
  const isLanding = isLandingRoom(room, isEmbedded)
  return {
    replacedBy,
    predecessor: view?.info.predecessor ?? null,
    isLanding,
    mayPost: mayPostIn({
      hasView: view !== null,
      isLanding,
      replacedBy,
      room,
      ownPowerLevel: permissions?.ownPowerLevel
    }),
    isDirect: isDirectRoom(room, view?.info.directUserId),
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
  const isWaiting = isAwaitingRoom({
    isOutside: sources.isOutside,
    isPending: sources.isPending,
    hasRoom: Boolean(view),
    isSettled: sources.isSettled,
    messageCount: messages.length,
    isSyncReady: sources.isSyncReady,
    isLanding
  })
  useEffect(() => {
    if (!isWaiting) markRoomOpenShown(roomId)
  }, [isWaiting, roomId])
  const hasTimedOut = useLatchAfter(isWaiting, LOADING_TIMEOUT_MS)
  return {
    messages,
    isWaiting,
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
  sources: RoomSources & { roomId: string },
  room: Room | undefined,
  isPeerGone: boolean
): string {
  const { t } = useI18n()
  const { roomId, view, archivedRoom, preview, isOutside } = sources
  const known = [view?.info, room, archivedRoom, preview]
  // Until its people are known, a chat of two is named by its id
  const name = roomNameOf(known, isOutside ? undefined : roomId)
  if (name === undefined) return t('common.loading')
  return isPeerGone ? t('rooms.discussionWith', { name }) : name
}
