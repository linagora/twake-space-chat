import { type ReactElement } from 'react'

import { emptyCardOf, type EmptyCard } from '@/domain/conversationParts'
import { type Room } from '@/domain/room'
import { type RoomPermissions } from '@/domain/roomManagement'
import { EmptyConversation } from '@/ds/EmptyConversation/EmptyConversation'
import { EmptyState } from '@/ds/EmptyState/EmptyState'

import { AssistantOnboarding } from './AssistantOnboarding'
import { EncryptDirectChat } from './EncryptDirectChat'
import { formatShortDate } from './format'
import { type ConversationRoom } from './useConversationRoom'
import { useI18n } from './useI18n'

interface CardProps {
  roomId: string
  /** Under the lines of the timeline, or centred over an empty one (D586). */
  isInline: boolean
  /** Nothing in the timeline, not even a file going up (D513). */
  isEmpty: boolean
  isDirect: boolean
  /** The room as listed: whether it is encrypted. */
  listedRoom: Room | undefined
  /** Whether the user may turn encryption on (D203). */
  permissions: RoomPermissions | undefined
  /** Invite followers, copy the public link (`useBroadcastActions`). */
  broadcastActions: ReactElement | undefined
}

/**
 * Which card the room shows, from what the pane knows of it (a pure rule,
 * `emptyCardOf`). Used by: ChatPane.
 */
export function emptyCardForRoom(
  room: ConversationRoom,
  facts: { isEmbedded: boolean; isEmpty: boolean; isAssistantRoom: boolean }
): EmptyCard<Room> | null {
  return emptyCardOf({
    isLanding: room.isLanding,
    isWaiting: room.isWaiting,
    hasView: Boolean(room.view),
    room: room.listedRoom,
    isPeerBlocked: room.isPeerBlocked,
    mayPost: room.mayPost,
    ...facts
  })
}

/**
 * The card of the conversation: an empty one, by kind (`emptyCardOf`), or
 * the onboarding of the user's assistant. Nothing when `card` is null.
 *
 * Used by: ChatPane, above the messages (the assistant keeps its card above
 * them, D153) or after them in an empty conversation.
 */
export function ChatPaneEmptyCard({
  card,
  ...props
}: CardProps & { card: EmptyCard<Room> | null }): ReactElement | null {
  const { t } = useI18n()
  const { isInline } = props
  switch (card?.kind) {
    case 'broadcast':
      return (
        <BroadcastCard
          room={card.room}
          isEmbedded={card.isEmbedded}
          {...props}
        />
      )
    case 'assistant':
      return <AssistantCard {...props} />
    case 'embedded':
      return (
        <EmptyState
          data-testid="empty-conversation"
          image="/images/empty-chat.svg"
          title={t('chat.emptyEmbed')}
          isInline={isInline}
        />
      )
    case 'blocked':
      // Their messages are hidden, not a new chat (#461)
      return (
        <EmptyConversation
          title={t('header.blockedEmpty')}
          isInline={isInline}
        />
      )
    case 'read-only':
      // Nothing to invite a reader to write
      return (
        <EmptyConversation title={t('chat.noMessages')} isInline={isInline} />
      )
    case 'congrats':
      return <CongratsCard {...props} />
    default:
      return null
  }
}

/**
 * The assistant of the user keeps its card at the top, its messages under
 * it (D153): in the flow once there are some.
 */
function AssistantCard({ roomId, isEmpty, isInline }: CardProps): ReactElement {
  return <AssistantOnboarding roomId={roomId} isInline={!isEmpty || isInline} />
}

/** An empty broadcast channel invites its followers, framed or not. */
function BroadcastCard({
  room,
  isEmbedded,
  isInline,
  broadcastActions
}: CardProps & { room: Room; isEmbedded: boolean }): ReactElement {
  const { t } = useI18n()
  const title = t('chat.channelCreated', { name: room.name })
  if (isEmbedded) {
    return (
      <EmptyState
        data-testid="empty-conversation"
        image="/images/empty-chat.svg"
        title={title}
        isInline={isInline}
      >
        {broadcastActions}
      </EmptyState>
    )
  }
  return (
    <EmptyConversation
      hint={room.createdAt === undefined ? '' : formatShortDate(room.createdAt)}
      title={title}
      description={t('chat.broadcastExplainer')}
      action={broadcastActions}
      isInline={isInline}
    />
  )
}

/** What the new conversation offers, as the Figma card. */
function CongratsCard({
  roomId,
  isInline,
  isDirect,
  listedRoom,
  permissions
}: CardProps): ReactElement {
  const { t } = useI18n()
  const isEncrypted = listedRoom?.isEncrypted === true
  return (
    <EmptyConversation
      title={t('header.congrats')}
      isInline={isInline}
      // Encryption only where the room has it
      points={[
        ...(isDirect ? [] : [t('header.congratsMembers')]),
        t('header.congratsHistory'),
        ...(isEncrypted ? [t('header.congratsEncrypted')] : []),
        ...(isDirect ? [] : [t('header.congratsAdmins')])
      ]}
      // A direct chat in the clear says so, and offers to
      // encrypt it before the first message (D397, D203)
      {...(isDirect &&
        !isEncrypted && {
          description: t('header.congratsClear'),
          ...(permissions?.canEncrypt && {
            action: <EncryptDirectChat roomId={roomId} />
          })
        })}
    />
  )
}
