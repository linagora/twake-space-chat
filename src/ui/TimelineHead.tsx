import { type ReactElement, type RefObject } from 'react'
import { useNavigate } from 'react-router'

import { Button, Typography } from '@linagora/twake-mui'

import { type TimelineHead as Head } from '@/domain/conversationParts'
import { MessagesSkeleton } from '@/ds/MessagesSkeleton/MessagesSkeleton'
import { Stack } from '@/ds/Stack/Stack'
import { type TimelineProps } from '@/ds/Timeline/Timeline'

import { FormerConversations } from './FormerConversations'
import { RoomUnavailable } from './RoomUnavailable'
import { useChatApp } from './chatAppContext'
import { SpaceLanding } from './lazyPanels'
import { type ConversationRoom } from './useConversationRoom'
import { useI18n } from './useI18n'
import { type useTimelineHistory } from './useTimelineHistory'

type History = ReturnType<typeof useTimelineHistory>

/**
 * The top of the timeline, above the messages: older messages to load, the
 * date of a Delete chat, the link to the room this one replaced, the earlier
 * conversations with the person of a direct message, a room that is not
 * there, the wait, and the landing of a space. Each part decides
 * nothing: `timelineHeadOf` (domain) says which show.
 *
 * Used by: ChatPane (first children of its Timeline).
 */
export function TimelineHead({
  roomId,
  room,
  loadOlder,
  onOpenInfo
}: {
  roomId: string
  room: Pick<
    ConversationRoom,
    'head' | 'via' | 'archivedRoom' | 'isLanding' | 'view' | 'listedRoom'
  >
  loadOlder: History['loadOlder']
  /** The landing of a space opens its info. */
  onOpenInfo: () => void
}): ReactElement {
  const { head, view, listedRoom } = room
  return (
    <>
      <OlderMessages isShown={head.hasOlder} loadOlder={loadOlder} />
      <DeletedBefore date={head.deletedBefore} />
      <Predecessor roomId={head.predecessor} />
      <FormerConversations roomId={roomId} />
      {head.isUnavailable ? (
        <RoomUnavailable
          roomId={roomId}
          via={room.via}
          ban={room.archivedRoom?.ban}
        />
      ) : null}
      <Loading state={head.loading} />
      {room.isLanding && view && listedRoom ? (
        <SpaceLanding
          info={view.info}
          isOpenToAll={listedRoom.isOpenToAll === true}
          onOpenInfo={onOpenInfo}
        />
      ) : null}
    </>
  )
}

function OlderMessages({
  isShown,
  loadOlder
}: {
  isShown: boolean
  loadOlder: History['loadOlder']
}): ReactElement | null {
  const { t } = useI18n()
  if (!isShown) return null
  return (
    <Stack align="center" paddingY={1}>
      <Button
        size="small"
        // Not `disabled`: the button pressed keeps the focus of the
        // keyboard while the page loads (WCAG 2.4.3)
        aria-disabled={loadOlder.isPending}
        data-testid="chat-older"
        onClick={() => {
          if (!loadOlder.isPending) loadOlder.mutate()
        }}
      >
        {t('chat.older')}
      </Button>
    </Stack>
  )
}

/** A chat that came back after Delete chat (D186). */
function DeletedBefore({ date }: { date: number | null }): ReactElement | null {
  const { t, lang } = useI18n()
  if (date === null) return null
  return (
    <Stack align="center" paddingY={1}>
      <Typography
        variant="body2"
        color="text.secondary"
        data-testid="chat-deleted-before"
      >
        {t('chat.deletedBefore', {
          date: new Intl.DateTimeFormat(lang, { dateStyle: 'long' }).format(
            date
          )
        })}
      </Typography>
    </Stack>
  )
}

/**
 * An upgraded room: its history goes on in the old one, which opens at its
 * end, the tombstone; one the user is not in offers to join (#462).
 */
function Predecessor({
  roomId
}: {
  roomId: string | null
}): ReactElement | null {
  const { t } = useI18n()
  const navigate = useNavigate()
  if (!roomId) return null
  return (
    <Stack
      direction="row"
      align="center"
      justify="center"
      gap={1}
      paddingY={1}
      data-testid="room-predecessor"
    >
      <Typography variant="body2" color="text.secondary">
        {t('chat.continuesOlder')}
      </Typography>
      <Button
        size="small"
        data-testid="room-predecessor-open"
        onClick={() => {
          void navigate(`/rooms/${encodeURIComponent(roomId)}`)
        }}
      >
        {t('chat.openPredecessor')}
      </Button>
    </Stack>
  )
}

function Loading({ state }: { state: Head['loading'] }): ReactElement | null {
  const { t } = useI18n()
  if (state === 'failed') {
    return (
      <Stack
        padding={3}
        gap={1}
        align="center"
        textAlign="center"
        data-testid="chat-loading-failed"
      >
        <Typography role="alert" variant="body2">
          {t('chat.loadingTooLong')}
        </Typography>
        <Button
          size="small"
          data-testid="chat-loading-retry"
          onClick={() => {
            window.location.reload()
          }}
        >
          {t('common.retry')}
        </Button>
      </Stack>
    )
  }
  if (state === 'skeleton') {
    return (
      <MessagesSkeleton
        label={t('common.loading')}
        data-testid="chat-loading"
      />
    )
  }
  return null
}

/**
 * The button « Jump to latest » of the Timeline, with the count of the
 * messages below, while the reader is away from the bottom; undefined at the
 * bottom.
 *
 * Used by: ChatPane (`newBelow` of its Timeline).
 */
export function useJumpToLatest(
  roomId: string,
  history: History,
  scroller: RefObject<HTMLDivElement | null>
): TimelineProps['newBelow'] {
  const { t } = useI18n()
  const { app } = useChatApp()
  if (!history.isAway) return undefined
  return {
    label: t('chat.jumpToLatest'),
    count: history.newBelow,
    countLabel: t('chat.newBelow', { smart_count: history.newBelow }),
    onClick: () => {
      app.tracking.trackUiAction({
        name: 'latest_messages_shown',
        roomId,
        count: history.newBelow,
        input: 'pointer'
      })
      history.stickToBottom()
      // The button goes away: the focus stays in the conversation
      scroller.current?.focus()
    }
  }
}
