import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState, type ReactElement } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router'

import {
  Alert,
  Button,
  Typography,
  useMediaQuery,
  useTheme
} from '@linagora/twake-mui'

import { findCallThread } from '@/domain/call'
import {
  assistantOfferIn,
  hasAssistantIn,
  isAwaitingRoom,
  isCardInlineIn,
  isDirectRoom,
  isEmptyConversation,
  isEncryptedConversation,
  isLandingRoom,
  mayPostIn,
  offersAddContact,
  peerStateOf,
  roomNameOf,
  splitsCallChat
} from '@/domain/conversationView'
import { shownUnreadCount } from '@/domain/readState'
import { offersScribe } from '@/domain/room'
import { BannerStack } from '@/ds/BannerStack/BannerStack'
import { CallLayout } from '@/ds/CallLayout/CallLayout'
import { Composer, type ComposerSuggestion } from '@/ds/Composer/Composer'
import { DropZone } from '@/ds/DropZone/DropZone'
import { EmptyConversation } from '@/ds/EmptyConversation/EmptyConversation'
import { EmptyState } from '@/ds/EmptyState/EmptyState'
import { LiveStatus } from '@/ds/LiveStatus/LiveStatus'
import { MessagesSkeleton } from '@/ds/MessagesSkeleton/MessagesSkeleton'
import { Stack } from '@/ds/Stack/Stack'
import { Timeline } from '@/ds/Timeline/Timeline'

import { AddMembersDialog } from './AddMembersDialog'
import { useAssistantConsentBanners } from './AssistantConsentBanners'
import { AssistantOnboarding } from './AssistantOnboarding'
import { AssistantPrivacyDialog } from './AssistantPrivacyDialog'
import { AssistantRequestCard } from './AssistantRequestCard'
import { useBroadcastActions } from './BroadcastActions'
import { ChatPaneHeader } from './ChatPaneHeader'
import { ConversationComposer } from './ConversationComposer'
import {
  UnavailableNotice,
  useAddContactBanner,
  UnblockBar
} from './DirectBanners'
import { EncryptDirectChat } from './EncryptDirectChat'
import { IdentityLines } from './IdentityLines'
import { MessageRun } from './MessageRun'
import { MessageSelectionBar } from './MessageSelectionBar'
import { PinnedBar } from './PinnedBar'
import { RoomReplaced } from './RoomReplaced'
import { RoomSearchBand } from './RoomSearchBand'
import { RoomUnavailable } from './RoomUnavailable'
import { ThreadConversation } from './ThreadConversation'
import { UnreadThreadBanner } from './UnreadThreadBanner'
import { OngoingCallBanner } from './calls/CallEntry'
import { detachCall, useIsCallInRoom } from './calls/callPlacement'
import { useChatApp } from './chatAppContext'
import { describeError } from './describeError'
import { draftKey, keepUnsentAsDraft } from './drafts'
import { describeTyping, formatShortDate } from './format'
import { CallView, PollDialog, SpaceLanding } from './lazyPanels'
import {
  archiveQuery,
  chatKeys,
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
import { useRoomSearchMatches } from './roomSearchMatches'
import { markSendSubmitted } from './sendTiming'
import { useCommandSuggestions } from './useCommandSuggestions'
import { useConversationUploads } from './useConversationUploads'
import { useI18n } from './useI18n'
import { useLatchAfter } from './useLatchAfter'
import { useMessageActions } from './useMessageActions'
import { useIsMyAssistant, useMyBot } from './useMyBot'
import { useOpenQuestion } from './useOpenQuestion'
import { useReadOnOpen } from './useReadOnOpen'
import { usePresenceText, useStatus } from './useStatus'
import { useTimelineHistory } from './useTimelineHistory'
import { useVoiceMessage } from './useVoiceMessage'

/**
 * How long a room may take to arrive, once the first sync is done, before it
 * is called unknown: one outside the first page of the list comes by its own
 * subscription.
 */
const SETTLE_MS = 4000
/** How long the conversation may load before it says something is wrong. */
const LOADING_TIMEOUT_MS = 30_000

export function ChatPane({
  roomId,
  isInfoOpen,
  onToggleInfo,
  onSearch,
  onShowPins,
  onOpenThread,
  onOpenProfile,
  mentionInsertion,
  focusEventId,
  isListFolded,
  onToggleList,
  isEmbedded = false,
  isAwayFromFrame = false
}: {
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
  /** The search of the room, in its info panel. */
  onSearch: () => void
  /** Several pins: the pinned bar opens them all in the side pane (D494). */
  onShowPins?: () => void
  onOpenThread: (threadId: string) => void
  onOpenProfile: (
    userId: string,
    source: 'author' | 'mention' | 'warning' | 'header_menu'
  ) => void
  /** The message a link points to (`?event=`): scrolled to and highlighted. */
  focusEventId: string | null
  /** A person to mention, sent from their profile. */
  mentionInsertion: { id: number; suggestion: ComposerSuggestion } | null
}): ReactElement {
  const assistant = useIsMyAssistant()
  const { t, lang } = useI18n()
  const { app, accountKey, userId: ownUserId } = useChatApp()
  // In a call, on a large screen: the call first, the conversation in a
  // column on its right (D8)
  // Detached, the call floats: the room is as without a call
  const isInCall = useIsCallInRoom(roomId)
  // The message a link or a search result led to stays highlighted until
  // the next press in the conversation
  const [pressedAfterId, setPressedAfterId] = useState<string | null>(null)
  // The link leaves the address once followed: its message keeps the
  // highlight until the next press (a search clears its own, `q`)
  const [linkedId, setLinkedId] = useState<string | null>(null)
  useEffect(() => {
    if (!focusEventId) return
    setLinkedId(focusEventId)
    setPressedAfterId(null)
  }, [focusEventId])
  const { data: view, isPending } = useQuery(
    chatViewQuery(app, accountKey, roomId)
  )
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
  const isOutside = view === null && preview?.isJoined === false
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
  const archivedRoom = archived?.find(entry => entry.roomId === roomId)
  const listed = rooms?.find(entry => entry.room.id === roomId)
  const unread = shownUnreadCount(listed)
  // Read from the room itself: the list stays empty until the first sync (D518),
  // and its count holds the threads, which the timeline does not show
  const { data: timelineUnread } = useQuery({
    ...timelineUnreadQuery(app, accountKey, roomId),
    enabled: isSyncReady
  })
  const isUnreadKnown = isSyncReady && Boolean(timelineUnread)
  const mainUnread = timelineUnread?.main ?? 0
  // A broadcast room: only those of the level it asks may post, the others
  // get no field the server would refuse (403)
  const listedRoom = listed?.room
  const { data: permissions } = useQuery(
    permissionsQuery(app, accountKey, roomId)
  )
  // An upgraded room is read-only: the new one takes over
  const replacedBy = view?.info.replacedBy ?? null
  // A room created by an upgrade links back to the history of the old one
  const predecessor = view?.info.predecessor ?? null
  const navigate = useNavigate()
  // Opened from Spotchat: the caret goes to the message field even after a
  // key, which otherwise leaves the focus on the title (D509)
  const isToCompose =
    (useLocation().state as { compose?: boolean } | null)?.compose === true
  // A space is no conversation: its channels are (D170). Inside Twake Space
  // the page still shows it while the space has no General room (D129)
  const isLanding = isLandingRoom(listedRoom, isEmbedded)
  // Nothing to write in a room the user is not in (D166)
  const mayPost = mayPostIn({
    hasView: view !== null,
    isLanding,
    replacedBy,
    room: listedRoom,
    ownPowerLevel: permissions?.ownPowerLevel
  })
  // Between two people, the header says the status of the other (D54)
  // A chat the user deleted is out of the list: the info still says it
  const isDirect = isDirectRoom(listedRoom, view?.info.directUserId)
  // An empty broadcast channel invites its followers (members not offered)
  const isBroadcast = listedRoom?.kind === 'broadcast'
  const { data: roomMembers = [], isSuccess: hasMembers } = useQuery({
    ...membersQuery(app, accountKey, roomId),
    enabled: isDirect || isBroadcast || listed?.room.isEncrypted === true
  })
  const queryClient = useQueryClient()
  const [isAddingFollowers, setIsAddingFollowers] = useState(false)
  // A blocked person: the composer gives way to « Unblock user » (D186)
  const { data: ignoredUsers = [] } = useQuery(
    ignoredUsersQuery(app, accountKey)
  )
  const { peer, peerId, isPeerBlocked, isPeerGone } = peerStateOf({
    isDirect,
    members: roomMembers,
    hasMembers,
    ownUserId,
    ignoredUsers
  })
  const peerStatus = useStatus(peerId)
  const peerPresence = usePresenceText(peerId)
  const [problem, setProblem] = useState<string | null>(null)
  const scroller = useRef<HTMLDivElement>(null)

  const messages = view?.messages ?? []
  // The room has not come yet, or its messages: no empty state meanwhile; a
  // room the user is not in waits for nothing, even the first sync
  const isWaiting = isAwaitingRoom({
    isOutside,
    isPending,
    hasRoom: Boolean(view),
    isSettled,
    messageCount: messages.length,
    isSyncReady,
    isLanding
  })
  // The first message, or the empty state, is on screen
  useEffect(() => {
    if (!isWaiting) markRoomOpenShown(roomId)
  }, [isWaiting, roomId])
  const hasTimedOut = useLatchAfter(isWaiting, LOADING_TIMEOUT_MS)
  // In a call of a channel, its chat goes to a thread of its own (D105); the
  // channel stays a press away
  const callThreadId = splitsCallChat({
    isInCall,
    isDirect,
    isVoice: listedRoom?.isVoice === true,
    mayPost
  })
    ? findCallThread(messages, Date.now())
    : null
  const [channelShownFor, setChannelShownFor] = useState<string | null>(null)
  const isCallThreadShown =
    callThreadId !== null && channelShownFor !== callThreadId
  const [threadProblem, setThreadProblem] = useState<string | null>(null)
  const openQuestion = useOpenQuestion(roomId, messages)
  // Under an empty broadcast channel, framed or not
  const broadcastActions = useBroadcastActions({
    roomId,
    canInvite: permissions?.canInvite === true,
    onInvite: () => {
      setIsAddingFollowers(true)
    }
  })

  const lastId = messages.at(-1)?.id ?? ''
  const messagesRef = useRef(messages)
  messagesRef.current = messages
  useEffect(() => {
    const keep = (): void => {
      keepUnsentAsDraft(roomId, messagesRef.current)
    }
    window.addEventListener('pagehide', keep)
    return () => {
      window.removeEventListener('pagehide', keep)
    }
  }, [roomId])
  // What a screen reader says: a new last message of someone else, never
  // the room as it opens nor a page of older ones (they come before it)
  const [announcement, setAnnouncement] = useState('')
  const announcedId = useRef<string | null>(null)
  useEffect(() => {
    const last = messages.at(-1)
    if (!last) return
    if (announcedId.current !== null && announcedId.current !== last.id) {
      if (!last.isOwn) setAnnouncement(`${last.senderName}: ${last.text}`)
    }
    announcedId.current = last.id
    // On a new last message only
  }, [lastId])
  // Deleted: its text must no longer be exposed
  const isLastDeleted = messages.at(-1)?.notice === 'deleted'
  useEffect(() => {
    if (isLastDeleted) setAnnouncement('')
  }, [isLastDeleted, lastId])

  // The open room is synced in full, even outside the room list window
  useEffect(() => {
    void app.rooms.openRoom(roomId, 'pointer')
  }, [app, roomId])

  const { firstNewId, firstUnreadId } = useReadOnOpen({
    roomId,
    isLanding,
    rowUnread: unread,
    mainUnread,
    isUnreadKnown,
    view,
    scroller
  })

  const history = useTimelineHistory({
    roomId,
    view,
    focusEventId,
    firstUnreadId,
    isHidden: isCallThreadShown,
    isUnreadKnown,
    scroller
  })

  const describe = (error: string): string =>
    error === 'room_not_ready'
      ? t('chat.notReady')
      : t('chat.sendFailed', { reason: describeError(t, error) })

  const botCommands = useCommandSuggestions(roomId)
  const { data: typingNames = [] } = useQuery({
    queryKey: chatKeys.typing(accountKey, roomId),
    queryFn: () => app.messages.fetchTypingNames(roomId)
  })
  const typingLabel = describeTyping(typingNames, t)
  // Leaving the room stops « is typing » there
  useEffect(
    () => () => {
      app.messages.notifyTyping(roomId, false)
    },
    [app, roomId]
  )

  const messageActions = useMessageActions(
    roomId,
    setProblem,
    async (text, replyToId, mentions) => {
      setProblem(null)
      history.stickToBottom()
      app.messages.notifyTyping(roomId, false)
      markSendSubmitted()
      const sending = app.messages.sendMessage(roomId, text, {
        input: 'keyboard',
        replyToId,
        mentions,
        commands: botCommands.commands
      })
      // The bubble at once: the client holds it before this read reaches it,
      // without waiting for the refresh of the whole account (LiveUpdates)
      void queryClient.invalidateQueries({
        queryKey: chatKeys.chatView(accountKey, roomId)
      })
      const result = await sending
      if (result.ok) return undefined
      setProblem(describe(result.error))
      return result.error === 'unknown_command' ? 'refused' : undefined
    },
    // No reply, nor thread, where the user may not post
    mayPost,
    draftKey(roomId)
  )
  const uploads = useConversationUploads({
    roomId,
    threadId: null,
    report: setProblem,
    isReady: !isPending && view !== undefined,
    draft: {
      key: draftKey(roomId),
      clear: messageActions.composer.clearDraft
    },
    reply: messageActions.composer.reply,
    onSending: history.stickToBottom
  })
  const { attachments } = uploads
  const isEmpty = isEmptyConversation(
    messages.length,
    attachments.outgoing !== null
  )
  const voice = useVoiceMessage(roomId, setProblem)
  const [isPollOpen, setIsPollOpen] = useState(false)
  // A search of the room: the bar goes from one message found to the next
  const searchMatches = useRoomSearchMatches(accountKey, roomId)
  const shownId = focusEventId ?? (searchMatches ? null : linkedId)
  const highlightedId = shownId === pressedAfterId ? null : shownId
  // An encrypted room, direct or channel: its assistant comes on request
  // only, once everyone else accepted (D132, D142)
  const isEncryptedRoom = isEncryptedConversation(listedRoom)
  // Its owner may ask to bring their assistant in, warned first; it comes
  // in once the other member accepted (D128, D132)
  const myBot = useMyBot()
  const myBotId = myBot?.userId ?? null
  const assistantConsent = view?.info.assistantConsent ?? {
    requests: [],
    answers: []
  }
  const assistantOffer = assistantOfferIn({
    isEncrypted: isEncryptedRoom,
    myBotId,
    permissions,
    members: roomMembers,
    consent: assistantConsent
  })
  const [isAssistantPrivacyOpen, setIsAssistantPrivacyOpen] = useState(false)
  const isAssistantRoom = assistant.isRoom(roomId)

  // Inside Twake Space, on the room it framed: no band of the room (D135)
  const isFramed = isEmbedded && !isAwayFromFrame
  const openAssistantPrivacy = (): void => {
    app.tracking.trackUiAction({
      name: 'assistant_privacy_opened',
      roomId,
      input: 'pointer'
    })
    setIsAssistantPrivacyOpen(true)
  }
  // On a phone the name keeps the header: search, the assistant and « Add to
  // contacts » go in its « … » (D473, D586)
  const isNarrow = useMediaQuery(useTheme().breakpoints.down('md'))
  const isInMenu = isNarrow && !isEmbedded && view !== null
  // A banner under the header, or on a phone an item of its « … » (D586)
  const addContact = useAddContactBanner({
    isOn: offersAddContact({
      isDirect,
      peerId,
      ownUserId,
      isPeerBlocked,
      isEmbedded,
      isAssistantRoom,
      hasView: view !== null
    }),
    isInMenu,
    userId: peerId ?? '',
    // The person's own name, never the name a direct room may carry
    name: peer?.matrixName ?? peer?.name ?? view?.info.name ?? ''
  })
  const paneHeader = (
    <ChatPaneHeader
      roomId={roomId}
      info={view?.info}
      // The name of the list, then a wait, until the room is read
      title={
        roomNameOf([view?.info, listedRoom, archivedRoom, preview]) ??
        t('common.loading')
      }
      isDirect={isDirect}
      peerId={peerId}
      peerStatus={peerStatus}
      peerPresence={peerPresence}
      typingLabel={typingLabel}
      isFramed={isFramed}
      isEmbedded={isEmbedded}
      isInCall={isInCall}
      isListFolded={isListFolded}
      onToggleList={onToggleList}
      isAssistantRoom={isAssistantRoom}
      hasAssistant={hasAssistantIn(listedRoom, assistantConsent, roomMembers)}
      assistantOffer={assistantOffer}
      onInviteAssistant={openAssistantPrivacy}
      isLanding={isLanding}
      mayPost={mayPost}
      isInfoOpen={isInfoOpen}
      onToggleInfo={onToggleInfo}
      onSearch={onSearch}
      onOpenProfile={onOpenProfile}
      isInMenu={isInMenu}
      addContact={addContact.menuAction}
    />
  )
  // One bar of notices under the header, the most urgent first (D356)
  const consentBanners = useAssistantConsentBanners({
    isOn: isEncryptedRoom,
    roomId,
    consent: assistantConsent,
    members: roomMembers,
    myBotId,
    ...(assistantOffer === 'invite'
      ? { onInviteOwn: openAssistantPrivacy }
      : {})
  })

  // Created, joined…, or the link to the older room: the card of an empty
  // conversation goes in the flow under them, near the composer, never over
  // them (D586). With nothing in the timeline it stays centred over it
  const isCardInline = isCardInlineIn(
    view?.lines.length ?? 0,
    predecessor !== null
  )
  const emptyCard =
    isLanding || isWaiting ? null : view &&
      isEmpty &&
      listedRoom &&
      isBroadcast ? (
      isEmbedded ? (
        <EmptyState
          data-testid="empty-conversation"
          image="/images/empty-chat.svg"
          title={t('chat.channelCreated', { name: listedRoom.name })}
          isInline={isCardInline}
        >
          {broadcastActions}
        </EmptyState>
      ) : (
        <EmptyConversation
          hint={
            listedRoom.createdAt === undefined
              ? ''
              : formatShortDate(listedRoom.createdAt)
          }
          title={t('chat.channelCreated', { name: listedRoom.name })}
          description={t('chat.broadcastExplainer')}
          action={broadcastActions}
          isInline={isCardInline}
        />
      )
    ) : view && !isEmbedded && isAssistantRoom ? (
      // The assistant of the user keeps its card at the top, its
      // messages under it (D153)
      <AssistantOnboarding
        roomId={roomId}
        isInline={!isEmpty || isCardInline}
      />
    ) : view && isEmpty ? (
      isEmbedded ? (
        <EmptyState
          data-testid="empty-conversation"
          image="/images/empty-chat.svg"
          title={t('chat.emptyEmbed')}
          isInline={isCardInline}
        />
      ) : isPeerBlocked ? (
        // Their messages are hidden, not a new chat (#461)
        <EmptyConversation
          title={t('header.blockedEmpty')}
          isInline={isCardInline}
        />
      ) : !mayPost ? (
        // Nothing to invite a reader to write
        <EmptyConversation
          title={t('chat.noMessages')}
          isInline={isCardInline}
        />
      ) : (
        <EmptyConversation
          title={t('header.congrats')}
          isInline={isCardInline}
          // What the new conversation offers, as the Figma card;
          // encryption only where the room has it
          points={[
            ...(isDirect ? [] : [t('header.congratsMembers')]),
            t('header.congratsHistory'),
            ...(listedRoom?.isEncrypted === true
              ? [t('header.congratsEncrypted')]
              : []),
            ...(isDirect ? [] : [t('header.congratsAdmins')])
          ]}
          // A direct chat in the clear says so, and offers to
          // encrypt it before the first message (D397, D203)
          {...(isDirect &&
            listedRoom?.isEncrypted !== true && {
              description: t('header.congratsClear'),
              ...(permissions?.canEncrypt && {
                action: <EncryptDirectChat roomId={roomId} />
              })
            })}
        />
      )
    ) : null

  const header = (
    <>
      {isFramed ? null : paneHeader}
      {isAssistantPrivacyOpen ? (
        <AssistantPrivacyDialog
          roomId={roomId}
          onClose={() => {
            setIsAssistantPrivacyOpen(false)
          }}
        />
      ) : null}
      <BannerStack
        key={roomId}
        items={[
          ...consentBanners,
          ...(addContact.item ? [addContact.item] : [])
        ]}
        previousLabel={t('chat.noticePrevious')}
        nextLabel={t('chat.noticeNext')}
        closeLabel={t('common.close')}
      />
      {addContact.toast}
      <PinnedBar roomId={roomId} onShowAll={onShowPins} />
      <OngoingCallBanner roomId={roomId} isDirect={isDirect} />
      {timelineUnread?.threadId ? (
        <UnreadThreadBanner
          threadId={timelineUnread.threadId}
          onOpen={onOpenThread}
        />
      ) : null}
      {/* A banner at the top, as the others: never between the
          conversation and the composer */}
      {problem ? (
        <Alert
          severity="warning"
          role="alert"
          onClose={() => {
            setProblem(null)
          }}
          data-testid="composer-problem"
        >
          {problem}
        </Alert>
      ) : null}
      <RoomSearchBand
        roomId={roomId}
        matches={searchMatches}
        focusEventId={focusEventId}
        onClose={() => {
          setLinkedId(null)
        }}
      />
      {/* Inside Twake Space no band above the conversation: the side pane
          button floats over it, under the bars (D135) */}
      {isFramed ? paneHeader : null}
    </>
  )

  return (
    <DropZone label={t('chat.dropToSend')} onDrop={uploads.attach}>
      <CallLayout
        isActive={isInCall}
        // Twake Space draws a call in a small window over its page (D91)
        isAloneWhenNarrow={isEmbedded}
        // A room without a call mounts no call view (its own chunk)
        call={
          isInCall ? (
            <CallView
              roomId={roomId}
              fills={isEmbedded ? 'always' : true}
              onDetach={
                isEmbedded
                  ? undefined
                  : () => {
                      app.tracking.trackUiAction({
                        name: 'call_window_changed',
                        roomId,
                        change: 'detached',
                        input: 'pointer'
                      })
                      detachCall(roomId)
                    }
              }
            />
          ) : null
        }
        above={header}
      >
        {callThreadId ? (
          <Stack
            direction="row"
            align="center"
            gap={2}
            // Inside Twake Space the side pane button floats at the right end
            // (D135): the toggle keeps to the start
            justify={
              isFramed ? 'start' : isCallThreadShown ? 'space-between' : 'end'
            }
            paddingX={2}
            paddingY={1}
          >
            {/* The channel is named by the header of the room */}
            {isCallThreadShown ? (
              <Typography variant="subtitle2" component="h2">
                {t('call.thread')}
              </Typography>
            ) : null}
            <Button
              size="small"
              data-testid="call-thread-toggle"
              onClick={() => {
                app.tracking.trackUiAction({
                  name: 'call_channel_shown',
                  roomId,
                  isShown: isCallThreadShown,
                  input: 'pointer'
                })
                history.leave()
                setChannelShownFor(isCallThreadShown ? callThreadId : null)
              }}
            >
              {isCallThreadShown ? t('call.showChannel') : t('call.showThread')}
            </Button>
          </Stack>
        ) : null}
        {isCallThreadShown ? (
          <ThreadConversation
            roomId={roomId}
            threadId={callThreadId}
            problem={threadProblem}
            onProblem={setThreadProblem}
            onOpenProfile={onOpenProfile}
          />
        ) : null}
        {/* Put away, not unmounted, while the call thread shows: its place
            is kept */}
        {!isCallThreadShown && messageActions.selection.ids ? (
          <MessageSelectionBar
            roomId={roomId}
            messages={messages}
            ids={messageActions.selection.ids}
            onDone={messageActions.selection.stop}
            notify={messageActions.selection.notify}
          />
        ) : null}
        <Timeline
          label={t('chat.timeline')}
          announcement={announcement}
          isCentered={isLanding}
          scroller={scroller}
          atBottom={history.atBottom}
          isHidden={isCallThreadShown}
          onResize={history.keepPlace}
          onScroll={history.onScroll}
          onPress={() => {
            setPressedAfterId(focusEventId)
          }}
          newBelow={
            history.isAway
              ? {
                  label: t('chat.jumpToLatest'),
                  count: history.newBelow,
                  countLabel: t('chat.newBelow', {
                    smart_count: history.newBelow
                  }),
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
              : undefined
          }
        >
          {view?.hasOlderMessages && !isLanding ? (
            <Stack align="center" paddingY={1}>
              <Button
                size="small"
                // Not `disabled`: the button pressed keeps the focus of the
                // keyboard while the page loads (WCAG 2.4.3)
                aria-disabled={history.loadOlder.isPending}
                onClick={() => {
                  if (!history.loadOlder.isPending) history.loadOlder.mutate()
                }}
              >
                {t('chat.older')}
              </Button>
            </Stack>
          ) : null}
          {view?.deletedBefore !== undefined &&
          view.messages.length > 0 &&
          !isLanding ? (
            // A chat that came back after Delete chat (D186)
            <Stack align="center" paddingY={1}>
              <Typography
                variant="body2"
                color="text.secondary"
                data-testid="chat-deleted-before"
              >
                {t('chat.deletedBefore', {
                  date: new Intl.DateTimeFormat(lang, {
                    dateStyle: 'long'
                  }).format(view.deletedBefore)
                })}
              </Typography>
            </Stack>
          ) : null}
          {view && !view.hasOlderMessages && predecessor && !isLanding ? (
            // An upgraded room: its history goes on in the old one, which
            // opens at its end, the tombstone; one the user is not in
            // offers to join (#462)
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
                onClick={() => {
                  void navigate(`/rooms/${encodeURIComponent(predecessor)}`)
                }}
              >
                {t('chat.openPredecessor')}
              </Button>
            </Stack>
          ) : null}
          {view === null && (isSettled || isOutside) ? (
            <RoomUnavailable
              roomId={roomId}
              via={via}
              ban={archivedRoom?.ban}
            />
          ) : null}
          {isWaiting && hasTimedOut ? (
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
                onClick={() => {
                  window.location.reload()
                }}
              >
                {t('common.retry')}
              </Button>
            </Stack>
          ) : isWaiting ? (
            <MessagesSkeleton
              label={t('common.loading')}
              data-testid="chat-loading"
            />
          ) : null}
          {isLanding && view && listedRoom ? (
            <SpaceLanding
              info={view.info}
              isOpenToAll={listedRoom.isOpenToAll === true}
              onOpenInfo={onToggleInfo}
            />
          ) : null}
          {/* The assistant keeps its card above its messages (D153); an
              empty conversation shows its card after its lines */}
          {isEmpty ? null : emptyCard}
          <MessageRun
            roomId={roomId}
            // Of the messages of a space, its landing keeps the calls:
            // their thread is read from there (D170, D172)
            messages={
              isLanding
                ? messages.filter(message => message.isCallThreadRoot)
                : messages
            }
            actionsFor={messageActions.actionsFor}
            firstNewId={firstNewId}
            focusEventId={highlightedId}
            onOpenThread={onOpenThread}
            onOpenProfile={onOpenProfile}
            selection={messageActions.selection}
            openQuestion={openQuestion}
            lines={isLanding ? [] : view?.lines}
          />
          {isEmpty ? emptyCard : null}
          {isEncryptedRoom ? (
            <AssistantRequestCard
              roomId={roomId}
              consent={assistantConsent}
              members={roomMembers}
              myBotId={myBotId}
            />
          ) : null}
          <IdentityLines roomId={roomId} myBotId={myBotId} />
          {attachments.outgoing}
        </Timeline>
        {isCallThreadShown ? null : (
          <>
            {isAddingFollowers ? (
              <AddMembersDialog
                roomId={roomId}
                spaceId={listedRoom?.parentSpaceIds[0]}
                memberIds={new Set(roomMembers.map(member => member.userId))}
                onClose={() => {
                  setIsAddingFollowers(false)
                }}
                onInvited={() => {
                  void queryClient.invalidateQueries({
                    queryKey: chatKeys.members(accountKey, roomId)
                  })
                }}
              />
            ) : null}
            {uploads.progress}
            {/* The header shows it; a screen reader hears it */}
            <LiveStatus text={typingLabel ?? ''} />
            {isPeerGone && view ? (
              <UnavailableNotice />
            ) : isPeerBlocked && peerId !== null && view ? (
              <UnblockBar userId={peerId} name={view.info.name} />
            ) : mayPost && voice.recorder ? (
              voice.recorder
            ) : mayPost ? (
              <ConversationComposer
                roomId={roomId}
                placeholder={t('chat.composer')}
                messageActions={messageActions}
                uploads={uploads}
                botCommands={botCommands}
                messages={messages}
                report={setProblem}
                hasScribe={listedRoom !== undefined && offersScribe(listedRoom)}
                insertion={mentionInsertion}
                focusKey={roomId}
                // eslint-disable-next-line jsx-a11y-x/no-autofocus -- asked for: the user picked this room in Spotchat to write in it (D509)
                autoFocus={isToCompose}
                onTextChange={text => {
                  app.messages.notifyTyping(roomId, text.trim() !== '')
                }}
                voice={voice.button}
                poll={
                  app.messages.createPoll
                    ? {
                        label: t('poll.create'),
                        onClick: () => {
                          setIsPollOpen(true)
                        }
                      }
                    : undefined
                }
              />
            ) : replacedBy ? (
              <RoomReplaced roomId={roomId} replacedBy={replacedBy} />
            ) : view === null || isLanding ? null : (
              // The composer stays, disabled, its hint saying why
              <Stack data-testid="cannot-post">
                <Composer
                  disabled
                  placeholder={t(
                    listedRoom?.kind === 'broadcast'
                      ? 'chat.cannotPost'
                      : 'chat.cannotPostAlone'
                  )}
                  attachLabel={t('chat.attach')}
                  sendLabel={t('common.send')}
                  onSend={() => undefined}
                />
              </Stack>
            )}
          </>
        )}
      </CallLayout>
      {messageActions.dialog}
      {uploads.dialogs}
      {isPollOpen ? (
        <PollDialog
          roomId={roomId}
          onClose={() => {
            setIsPollOpen(false)
          }}
          onFailed={setProblem}
        />
      ) : null}
    </DropZone>
  )
}
