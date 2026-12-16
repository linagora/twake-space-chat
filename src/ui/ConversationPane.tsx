import { useRef, useState, type ReactElement } from 'react'

import { type InputMethod } from '@/application/analytics/events'
import { footerOf, headOverWindow } from '@/domain/conversationParts'
import { isEmptyConversation } from '@/domain/conversationView'
import { CallLayout } from '@/ds/CallLayout/CallLayout'
import { DropZone } from '@/ds/DropZone/DropZone'
import { Timeline } from '@/ds/Timeline/Timeline'

import { CallThreadBand, useCallThread } from './CallThreadBand'
import { ChatPaneCall } from './ChatPaneCall'
import { ChatPaneEmptyCard, emptyCardForRoom } from './ChatPaneEmptyCard'
import { ChatPaneFooter, useBroadcastFollowers } from './ChatPaneFooter'
import { ChatPaneHeader } from './ChatPaneHeader'
import { ChatPaneTop, useAddContact } from './ChatPaneTop'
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
  /** The room list is put away, on a large screen. */
  isListFolded: boolean
  onToggleList: () => void
  /**
   * Inside Twake Space (D39): the messages, the composer, the info panel
   * and the call, over the whole page of Twake Space (D47); Twake Space
   * names the space.
   */
  isEmbedded?: boolean
  /**
   * Inside Twake Space, the room of a call, not the one Space framed (D195):
   * the band of its name above, as Space names another room.
   */
  isAwayFromFrame?: boolean
  onToggleInfo: () => void
  /** Twake Assistant is open in the side pane. */
  isAssistantOpen?: boolean
  /** Opens or closes it; `newSinceId` is the first unread message. */
  onToggleAssistant?: (newSinceId: string | null) => void
  /** Opens it on a period of the « Summarize › » menu, or replaces it. */
  onOpenAssistant?: OpenAssistant
  /** The search of the room, in its info panel. */
  onSearch: () => void
  /** Several pins: the pinned bar opens them all in the side pane (D494). */
  onShowPins?: () => void
  /** Opens the window of a thread, on one of its replies if given. */
  onOpenThread: (
    threadId: string,
    input?: InputMethod,
    eventId?: string
  ) => void
  onOpenProfile: (
    userId: string,
    source: 'author' | 'mention' | 'warning' | 'header_menu'
  ) => void
  /** The message a link points to (`?event=`): scrolled to and highlighted. */
  focusEventId: string | null
  /** In a forum room, the post open in the side pane (`?thread=`), marked in the list. */
  openPostId?: string | null
}

/**
 * The conversation of a room: its header and the bars under it, the call
 * and its thread, the timeline, and the composer or what takes its place.
 *
 * How it works: a composition. The room and its rules come from
 * `useConversationRoom`, the composer from `useRoomComposer`, the assistant
 * from `useRoomAssistant`; which card, head and footer show is decided by
 * the pure rules of `domain/conversationParts`, and each part renders
 * nothing when it has nothing to show, so that the pane itself has no branch.
 *
 * Used by: ChatPane.
 */
export function ConversationPane(props: ChatPaneProps): ReactElement {
  const { roomId, focusEventId, onOpenProfile, onOpenThread } = props
  const isEmbedded = props.isEmbedded === true
  // Inside Twake Space, on the room it framed: no band of the room (D135)
  const isFramed = isEmbedded && props.isAwayFromFrame !== true
  const { t } = useI18n()
  // In a call, on a large screen: the call first, the conversation in a
  // column on its right (D8)
  // Detached, the call floats: the room is as without a call
  const isInCall = useIsCallInRoom(roomId)
  // A supervised bot account sends nothing before « Take over » (D946)
  const isReadOnly = useIsReadOnly(roomId)
  // The message far back the view is around, after a jump to it (a pin, a
  // link): kept here, not in the address, which the jump leaves (D560)
  const [anchor, setAnchor] = useState<string | null>(null)
  const room = useConversationRoom(roomId, isEmbedded, anchor)
  // An old group of two may be the conversation with its person (PR #1379)
  useAdoptOnOpen(roomId)
  const [problem, setProblem] = useState<string | null>(null)
  const scroller = useRef<HTMLDivElement>(null)
  // In a room the header floats over the list, which scrolls under it
  const top = useFloatingHeader(isFramed, isInCall)
  // In a call of a channel, its chat goes to a thread of its own (D105); the
  // channel stays a press away
  const callThread = useCallThread(isInCall, room, isEmbedded)
  const openQuestion = useOpenQuestion(roomId, room.messages)
  const followers = useBroadcastFollowers(roomId, room)
  // Not read while it waits, nor before its view comes (a preview, a room
  // not there yet): its history is then the room as it opens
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
  // Twake Assistant beside the room, from the unread messages as they are now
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
  // After the history: the 2 s of the highlight start when the message shows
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
    <ChatPaneEmptyCard
      card={emptyCardForRoom(room, {
        isEmbedded,
        isEmpty,
        isAssistantRoom: assistant.isAssistantRoom
      })}
      roomId={roomId}
      isInline={room.isCardInline}
      isEmpty={isEmpty}
      isDirect={room.isDirect}
      listedRoom={room.listedRoom}
      permissions={room.permissions}
      broadcastActions={followers.actions}
    />
  )
  // The assistant keeps its card above its messages (D153); an empty
  // conversation shows its card after its lines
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

  // Ticked messages replace the room header; put away while the call thread shows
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
        // Twake Space draws a call in a small window over its page (D91)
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
            // Of the messages of a space, its landing keeps the calls:
            // their thread is read from there (D170, D172)
            // and of a room, the window over what it holds
            messages={history.shown.messages}
            actionsFor={messageActions.actionsFor}
            firstNewId={firstNewId}
            focusEventId={highlight.highlightedId}
            // Beside the call of a channel, in its column (#962)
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
