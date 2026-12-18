import { useRef, useState, type ReactElement } from 'react'

import { type InputMethod } from '@/application/analytics/events'
import { footerOf, headOverWindow } from '@/domain/conversationParts'
import { isEmptyConversation } from '@/domain/conversationView'
import { CallLayout } from '@/ds/CallLayout/CallLayout'
import { DropZone } from '@/ds/DropZone/DropZone'
import { Timeline } from '@/ds/Timeline/Timeline'

import { CallThreadBand, useCallThread } from './CallThreadBand'
import { ChatPaneCall } from './ChatPaneCall'
import { ChatPaneFooter, useBroadcastFollowers } from './ChatPaneFooter'
import { ChatPaneHeader } from './ChatPaneHeader'
import { ChatPaneTop, useAddContact } from './ChatPaneTop'
import { ConversationCard } from './ConversationCard'
import { useAdoptOnOpen } from './FormerConversations'
import { MessageRun } from './MessageRun'
import { TimelineHead, useJumpToLatest } from './TimelineHead'
import { useIsCallInRoom } from './calls/callPlacement'
import { MessageSelectionBar } from './lazyPanels'
import { showDateJumpFailed } from './showDateJumpFailed'
import { useIsReadOnly } from './takeOver'
import { useAnnouncement } from './useAnnouncement'
import {
  useAssistantPanelAction,
  type OpenAssistant
} from './useAssistantPanelOffer'
import { useConversationRoom } from './useConversationRoom'
import { useFloatingHeader } from './useFloatingHeader'
import { useI18n } from './useI18n'
import { useIdentityLines } from './useIdentityLines'
import { useJumpToMention } from './useJumpToMention'
import { useLinkedHighlight } from './useLinkedHighlight'
import { useOpenQuestion } from './useOpenQuestion'
import { useReadOnOpen } from './useReadOnOpen'
import { useRoomAssistant } from './useRoomAssistant'
import { useRoomComposer } from './useRoomComposer'
import { useTimelineHistory } from './useTimelineHistory'

export interface ChatPaneProps {
  roomId: string
  isInfoOpen: boolean
  isListFolded: boolean
  onToggleList: () => void
  intentActions?: ReactElement | undefined
  isEmbedded?: boolean
  isAwayFromFrame?: boolean
  onToggleInfo: () => void
  isAssistantOpen?: boolean
  onToggleAssistant?: (newSinceId: string | null) => void
  onOpenAssistant?: OpenAssistant
  onSearch: () => void
  onShowPins?: () => void
  onOpenThread: (
    threadId: string,
    input?: InputMethod,
    eventId?: string
  ) => void
  onOpenProfile: (
    userId: string,
    source: 'author' | 'mention' | 'warning' | 'header_menu'
  ) => void
  focusEventId: string | null
  openPostId?: string | null
}

export function ConversationPane(props: ChatPaneProps): ReactElement {
  const { roomId, focusEventId, onOpenProfile, onOpenThread } = props
  const isEmbedded = props.isEmbedded === true
  const isFramed = isEmbedded && props.isAwayFromFrame !== true
  const { t } = useI18n()
  const isInCall = useIsCallInRoom(roomId)
  const isReadOnly = useIsReadOnly(roomId)
  const [anchor, setAnchor] = useState<string | null>(null)
  const room = useConversationRoom(roomId, isEmbedded, anchor)
  useAdoptOnOpen(roomId)
  const [problem, setProblem] = useState<string | null>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const top = useFloatingHeader(isFramed, isInCall)
  const callThread = useCallThread(isInCall, room, isEmbedded)
  const openQuestion = useOpenQuestion(roomId, room.messages)
  const followers = useBroadcastFollowers(roomId, room)
  const announcement = useAnnouncement(
    room.messages,
    room.isWaiting || !room.view
  )
  const { firstNewId, firstUnreadId } = useReadOnOpen({
    roomId,
    isLanding: room.isLanding,
    rowUnread: room.unread,
    mainUnread: room.mainUnread,
    isUnreadKnown: room.isUnreadKnown,
    view: room.view,
    scroller
  })
  const assistantPanel = useAssistantPanelAction(props, firstNewId)
  const history = useTimelineHistory({
    roomId,
    view: room.view,
    focusEventId,
    firstUnreadId,
    isHidden: callThread.isCovered,
    isUnreadKnown: room.isUnreadKnown,
    anchorEventId: anchor,
    onAnchor: setAnchor,
    isJumping: room.isJumping,
    onDateJumpFailed: () => {
      showDateJumpFailed(t)
    },
    scroller,
    shown: room.shown
  })
  const highlight = useLinkedHighlight(
    roomId,
    focusEventId,
    history.shown.messages
  )
  const composer = useRoomComposer({
    roomId,
    room,
    report: setProblem,
    stickToBottom: history.stickToBottom
  })
  const { messageActions, uploads } = composer
  const isEmpty = isEmptyConversation(
    room.messages.length,
    uploads.attachments.outgoing !== null
  )
  const assistant = useRoomAssistant(roomId, room)
  const lines = useIdentityLines(roomId, assistant.myBotId, history.shown)
  const contact = useAddContact(room, isEmbedded, assistant.isAssistantRoom)
  const newBelow = useJumpToLatest(roomId, history, scroller)
  const mentionJump = useJumpToMention(roomId, onOpenThread)

  const card = (
    <ConversationCard
      room={room}
      roomId={roomId}
      isEmbedded={isEmbedded}
      isEmpty={isEmpty}
      isAssistantRoom={assistant.isAssistantRoom}
      broadcastActions={followers.actions}
    />
  )
  const [cardAbove, cardBelow] = isEmpty ? [null, card] : [card, null]
  const roomHeader = (
    <ChatPaneHeader
      roomId={roomId}
      info={room.view?.info}
      title={room.title}
      isDirect={room.isDirect}
      peerId={room.peerId}
      isPeerGone={room.isPeerGone}
      peerStatus={room.peerStatus}
      peerPresence={room.peerPresence}
      typingLabel={composer.typingLabel}
      isFramed={isFramed}
      isEmbedded={isEmbedded}
      isInCall={isInCall}
      isListFolded={props.isListFolded}
      onShowPins={props.onShowPins}
      onToggleList={props.onToggleList}
      intentActions={props.intentActions}
      isAssistantRoom={assistant.isAssistantRoom}
      hasAssistant={assistant.hasAssistant}
      assistantOffer={assistant.offer}
      onInviteAssistant={assistant.openPrivacy}
      assistantPanel={assistantPanel}
      isLanding={room.isLanding}
      mayPost={room.mayPost}
      isInfoOpen={props.isInfoOpen}
      onToggleInfo={props.onToggleInfo}
      onSearch={props.onSearch}
      onOpenProfile={onOpenProfile}
      isInMenu={contact.isInMenu}
      addContact={contact.menuAction}
    />
  )

  const paneHeader = (
    <MessageSelectionBar
      fallback={roomHeader}
      roomId={roomId}
      messages={room.messages}
      ids={callThread.isCovered ? null : messageActions.selection.ids}
      onDone={messageActions.selection.stop}
      inHeader={{ isFramed }}
    />
  )

  return (
    <DropZone
      label={t('chat.dropToSend')}
      onDrop={uploads.attach}
      disabled={messageActions.composer.isEditing || isReadOnly}
    >
      <CallLayout
        isActive={isInCall}
        isAloneWhenNarrow={isEmbedded}
        call={
          <ChatPaneCall
            roomId={roomId}
            isInCall={isInCall}
            isEmbedded={isEmbedded}
          />
        }
        above={
          <ChatPaneTop
            roomId={roomId}
            paneHeader={paneHeader}
            isFramed={isFramed}
            privacyDialog={assistant.privacyDialog}
            banners={assistant.banners}
            isDirect={room.isDirect}
            isInCall={isInCall}
            problem={problem}
            onCloseProblem={() => {
              setProblem(null)
            }}
            searchMatches={highlight.searchMatches}
            focusEventId={focusEventId}
            onCloseSearch={highlight.clearLink}
            hasPins={room.view?.info.hasPins === true}
            onShowPins={props.onShowPins}
            onHeight={top.setHeight}
          />
        }
      >
        <CallThreadBand
          roomId={roomId}
          callThread={callThread}
          isFramed={isFramed}
          onLeave={history.leave}
          onBack={composer.composeOnReturn}
          onOpenProfile={onOpenProfile}
        />
        <Timeline
          label={t('chat.timeline')}
          announcement={announcement}
          isCentered={room.isLanding}
          {...(top.isFloating && { topInset: top.height })}
          scroller={scroller}
          atBottom={history.atBottom}
          isHidden={callThread.isCovered}
          onResize={history.keepPlace}
          onScroll={history.onScroll}
          onStuck={history.onStuck}
          onPress={highlight.onPress}
          newBelow={newBelow}
          mentionJump={mentionJump}
        >
          <TimelineHead
            roomId={roomId}
            room={{
              ...room,
              head: headOverWindow(room.head, history.hiddenAbove)
            }}
            loadOlder={history.loadOlder}
            onOpenInfo={props.onToggleInfo}
          />
          {cardAbove}
          <MessageRun
            roomId={roomId}
            messages={history.shown.messages}
            actionsFor={messageActions.actionsFor}
            firstNewId={firstNewId}
            focusEventId={highlight.highlightedId}
            onOpenThread={callThread.openThreadOr(onOpenThread, history.leave)}
            onOpenProfile={onOpenProfile}
            selection={messageActions.selection}
            openQuestion={openQuestion}
            lines={lines}
          />
          {cardBelow}
          {assistant.requestCard}
          {uploads.attachments.outgoing}
        </Timeline>
        <ChatPaneFooter
          isHidden={callThread.isCovered}
          addFollowers={followers.dialog}
          footer={footerOf({
            hasView: Boolean(room.view),
            isAbsent: room.view === null,
            isSettled: room.isSettled,
            isOutside: room.isOutside,
            isLanding: room.isLanding,
            isPeerGone: room.isPeerGone,
            isPeerBlocked: room.isPeerBlocked,
            peerId: room.peerId,
            mayPost: room.mayPost,
            isRecording: composer.voice.recorder !== null,
            replacedBy: room.replacedBy
          })}
          roomId={roomId}
          room={room}
          composer={composer}
          report={setProblem}
        />
      </CallLayout>
      {messageActions.dialog}
      {uploads.dialogs}
      {composer.dialogs}
    </DropZone>
  )
}
