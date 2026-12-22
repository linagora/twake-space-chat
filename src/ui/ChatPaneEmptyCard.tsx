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
  isInline: boolean
  isEmpty: boolean
  isDirect: boolean
  listedRoom: Room | undefined
  permissions: RoomPermissions | undefined
  broadcastActions: ReactElement | undefined
}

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
      return (
        <EmptyConversation
          title={t('header.blockedEmpty')}
          isInline={isInline}
        />
      )
    case 'read-only':
      return (
        <EmptyConversation title={t('chat.noMessages')} isInline={isInline} />
      )
    case 'congrats':
      return <CongratsCard {...props} />
    default:
      return null
  }
}

function AssistantCard({ roomId, isEmpty, isInline }: CardProps): ReactElement {
  return <AssistantOnboarding roomId={roomId} isInline={!isEmpty || isInline} />
}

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
      points={[
        ...(isDirect ? [] : [t('header.congratsMembers')]),
        t('header.congratsHistory'),
        ...(isEncrypted ? [t('header.congratsEncrypted')] : []),
        ...(isDirect ? [] : [t('header.congratsAdmins')])
      ]}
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
