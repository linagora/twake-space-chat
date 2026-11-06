import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState, type ReactElement } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router'

import { Assistant, Icon, Magnifier } from '@linagora/twake-icons'
import {
  Alert,
  Button,
  Typography,
  useMediaQuery,
  useTheme
} from '@linagora/twake-mui'

import {
  assistantConsentStatus,
  peopleOf,
  presentRequest
} from '@/domain/assistantConsent'
import { findCallThread } from '@/domain/call'
import {
  isDirectRoom,
  isEncryptedConversation,
  isLandingRoom,
  mayPostIn,
  peerStateOf,
  splitsCallChat
} from '@/domain/conversationView'
import { findFirstUnreadId } from '@/domain/message'
import { offersScribe } from '@/domain/room'
import { isRoomOwner } from '@/domain/roomManagement'
import { AssistantMark } from '@/ds/AssistantMark/AssistantMark'
import { BannerStack } from '@/ds/BannerStack/BannerStack'
import { CallLayout } from '@/ds/CallLayout/CallLayout'
import { Composer, type ComposerSuggestion } from '@/ds/Composer/Composer'
import { DropZone } from '@/ds/DropZone/DropZone'
import { EmptyConversation } from '@/ds/EmptyConversation/EmptyConversation'
import { EmptyState } from '@/ds/EmptyState/EmptyState'
import { IconAction } from '@/ds/IconAction/IconAction'
import { LiveStatus } from '@/ds/LiveStatus/LiveStatus'
import { MessagesSkeleton } from '@/ds/MessagesSkeleton/MessagesSkeleton'
import { PaneHeader } from '@/ds/PaneHeader/PaneHeader'
import { SearchMatchBar } from '@/ds/SearchMatchBar/SearchMatchBar'
import { Stack } from '@/ds/Stack/Stack'
import { StatusLine } from '@/ds/StatusLine/StatusLine'
import { Timeline } from '@/ds/Timeline/Timeline'
import { SidePanel } from '@/ds/icons'

import { AddMembersDialog } from './AddMembersDialog'
import { useAssistantConsentBanners } from './AssistantConsentBanners'
import { AssistantOnboarding } from './AssistantOnboarding'
import { AssistantPrivacyDialog } from './AssistantPrivacyDialog'
import { AssistantRequestCard } from './AssistantRequestCard'
import { BackToList, ListFoldButton } from './BackToList'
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
import { PersonAvatar } from './PersonAvatar'
import { PinnedBar } from './PinnedBar'
import { RoomHeaderMenu } from './RoomHeaderMenu'
import { RoomReplaced } from './RoomReplaced'
import { RoomUnavailable } from './RoomUnavailable'
import { ThreadConversation } from './ThreadConversation'
import { CallButton, OngoingCallBanner } from './calls/CallEntry'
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
import { setRoomSearchMatches, useRoomSearchMatches } from './roomSearchMatches'
import { markSendSubmitted } from './sendTiming'
import { useCommandSuggestions } from './useCommandSuggestions'
import { useConversationUploads } from './useConversationUploads'
import { useI18n } from './useI18n'
import { useMessageActions } from './useMessageActions'
import { useIsMyAssistant, useMyBot } from './useMyBot'
import { useOpenQuestion } from './useOpenQuestion'
import { usePublicLink } from './usePublicLink'
import { useReadLanding, useReadOnScreen } from './useReadOnScreen'
import { UnreadThreadBanner } from './UnreadThreadBanner'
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
  const [isSettled, setIsSettled] = useState(false)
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
  useEffect(() => {
    if (!isSyncReady) return
    const timer = setTimeout(() => {
      setIsSettled(true)
    }, SETTLE_MS)
    return () => {
      clearTimeout(timer)
    }
  }, [isSyncReady])
  const { data: rooms } = useQuery(roomListQuery(app, accountKey))
  // A room the user is not in, maybe of another server: its preview at once,
  // asked through the servers of the link, without waiting for the sync
  const [searchParams, setSearchParams] = useSearchParams()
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
  // The count its row shows: a muted room counts nothing but shows its
  // messages in grey, and what it shows reads them too
  const unread = listed
    ? listed.unread.unreadCount || (listed.silentCount ?? 0)
    : 0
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
  const publicLink = usePublicLink(roomId)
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
  const isWaiting =
    !isOutside &&
    (isPending ||
      (!view && !isSettled) ||
      (messages.length === 0 && !isSyncReady && !isLanding))
  // The first message, or the empty state, is on screen
  useEffect(() => {
    if (!isWaiting) markRoomOpenShown(roomId)
  }, [isWaiting, roomId])
  const [hasTimedOut, setHasTimedOut] = useState(false)
  useEffect(() => {
    if (!isWaiting) return
    const timer = setTimeout(() => {
      setHasTimedOut(true)
    }, LOADING_TIMEOUT_MS)
    return () => {
      clearTimeout(timer)
    }
  }, [isWaiting])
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
  const broadcastActions =
    permissions?.canInvite || publicLink.link ? (
      <Stack direction="row" gap={1} justify="center" wrap>
        {permissions?.canInvite ? (
          <Button
            variant="contained"
            data-testid="invite-followers"
            onClick={() => {
              setIsAddingFollowers(true)
            }}
          >
            {t('chat.inviteFollowers')}
          </Button>
        ) : null}
        {/* The page of the channel for people without an account (D112) */}
        {publicLink.link ? (
          <Button
            variant="outlined"
            data-testid="empty-public-link"
            onClick={publicLink.copy}
          >
            {publicLink.isCopied ? t('info.copied') : t('chat.copyPublicLink')}
          </Button>
        ) : null}
      </Stack>
    ) : undefined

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

  useReadLanding(isLanding, roomId, unread, app.rooms.markRoomAsRead)
  const firstNewId = useReadOnScreen({
    roomId,
    unread: mainUnread,
    // Not before the count: it opens at the bottom, and would read it all
    messages: isUnreadKnown ? view?.messages : undefined,
    scroller,
    read: app.rooms.readOnScreen
  })

  const history = useTimelineHistory({
    roomId,
    view,
    focusEventId,
    firstUnreadId:
      firstNewId ??
      (view && mainUnread > 0
        ? findFirstUnreadId(view.messages, mainUnread)
        : null),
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
  // A file going up, or that failed, is in the timeline: no card of an empty
  // conversation over it (D513)
  const isEmpty = messages.length === 0 && attachments.outgoing === null
  const voice = useVoiceMessage(roomId, setProblem)
  const [isPollOpen, setIsPollOpen] = useState(false)
  // A search of the room: the bar goes from one message found to the next
  const searchMatches = useRoomSearchMatches(accountKey, roomId)
  const shownId = focusEventId ?? (searchMatches ? null : linkedId)
  const highlightedId = shownId === pressedAfterId ? null : shownId
  const matchIndex =
    searchMatches && focusEventId
      ? searchMatches.messageIds.indexOf(focusEventId)
      : -1
  const goToMatch = (index: number, direction: 'older' | 'newer'): void => {
    const messageId = searchMatches?.messageIds[index]
    if (!messageId) return
    setSearchParams(params => {
      params.set('event', messageId)
      return params
    })
    app.tracking.trackUiAction({
      name: 'search_match_moved',
      roomId,
      direction,
      input: 'pointer'
    })
  }
  // An encrypted room, direct or channel: its assistant comes on request
  // only, once everyone else accepted (D132, D142)
  const isEncryptedRoom = isEncryptedConversation(listedRoom)
  // Its owner may ask to bring their assistant in, warned first; it comes
  // in once the other member accepted (D128, D132)
  const myBot = useMyBot()
  const assistantConsent = view?.info.assistantConsent ?? {
    requests: [],
    answers: []
  }
  const ownRequest =
    myBot === null
      ? 'none'
      : assistantConsentStatus(
          assistantConsent,
          myBot.userId,
          peopleOf(roomMembers, assistantConsent)
        ).kind
  // Only where nothing else reads: in the clear the listener does (D553)
  const mayAskForAssistant =
    isEncryptedRoom &&
    myBot !== null &&
    permissions !== undefined &&
    isRoomOwner(permissions) &&
    !roomMembers.some(member => member.userId === myBot.userId)
  const canAskForAssistant =
    mayAskForAssistant && (ownRequest === 'none' || ownRequest === 'refused')
  const isAssistantPending = mayAskForAssistant && ownRequest === 'pending'
  const [isAssistantPrivacyOpen, setIsAssistantPrivacyOpen] = useState(false)
  // An assistant someone brought in reads along: its mark beside the name
  const hasAssistant =
    listedRoom?.hasAssistant === true ||
    presentRequest(assistantConsent, roomMembers) !== undefined

  // Inside Twake Space, on the room it framed: no band of the room (D135)
  const isFramed = isEmbedded && !isAwayFromFrame
  // On a phone the name keeps the header: search and the assistant go in
  // the « … » (D473)
  const isNarrow = useMediaQuery(useTheme().breakpoints.down('md'))
  const isInMenu = isNarrow && !isEmbedded && Boolean(view)
  const openAssistantPrivacy = (): void => {
    app.tracking.trackUiAction({
      name: 'assistant_privacy_opened',
      roomId,
      input: 'pointer'
    })
    setIsAssistantPrivacyOpen(true)
  }
  const assistantAction = canAskForAssistant
    ? { label: t('chat.inviteAssistant'), onClick: openAssistantPrivacy }
    : isAssistantPending
      ? { label: t('chat.assistantConsent.pending'), onClick: null }
      : null
  // A banner under the header, or on a phone an item of its « … » (D586)
  const addContact = useAddContactBanner({
    isOn:
      isDirect &&
      peerId !== null &&
      peerId !== ownUserId &&
      !isEmbedded &&
      !isPeerBlocked &&
      !assistant.isRoom(roomId) &&
      view !== null,
    isInMenu,
    userId: peerId ?? '',
    // The person's own name, never the name a direct room may carry
    name: peer?.matrixName ?? peer?.name ?? view?.info.name ?? ''
  })
  const paneHeader = (
    <PaneHeader
      level={1}
      focusKey={roomId}
      isTitleHidden={isFramed}
      isFloating={isFramed}
      navigation={
        isEmbedded ? undefined : (
          <>
            <BackToList />
            {/* Only a call folds the list; the button brings it back */}
            {isInCall && (
              <ListFoldButton isFolded={isListFolded} onToggle={onToggleList} />
            )}
          </>
        )
      }
      avatar={
        view && !isEmbedded ? (
          <PersonAvatar
            name={view.info.name}
            mxcUrl={view.info.avatarUrl}
            size={32}
            isAssistant={assistant.isRoom(roomId)}
            presenceOf={isDirect ? peerId : null}
          />
        ) : null
      }
      // Never an empty heading (RGAA 9.1): the name of the list, then a
      // wait, until the room is read
      title={
        [
          view?.info.name,
          listedRoom?.name,
          archivedRoom?.name,
          preview?.name
        ].find(Boolean) ?? t('common.loading')
      }
      titleBadge={
        hasAssistant && !isEmbedded ? (
          <AssistantMark
            label={t('rooms.hasAssistant')}
            size={18}
            data-testid="header-assistant"
          />
        ) : null
      }
      // The avatar, the name and the members open the info of the room
      onTitleClick={isEmbedded ? undefined : onToggleInfo}
      titleActionLabel={t('info.show')}
      // « Pierre is typing… » in place of the members, as in the Flutter
      // client; a direct message never counts its two members
      subtitle={
        view ? (
          isDirect ? (
            <StatusLine
              typing={typingLabel}
              status={peerStatus}
              presence={peerPresence}
            />
          ) : (
            (typingLabel ??
            t('info.members', { smart_count: view.info.memberCount }))
          )
        ) : undefined
      }
      actions={
        <>
          {/* Invited by choice, after a warning (D128, D553): the sparkle of
              the mockup */}
          {assistantAction && !isInMenu ? (
            <IconAction
              label={assistantAction.label}
              disabled={!assistantAction.onClick}
              data-testid={
                assistantAction.onClick
                  ? 'header-invite-assistant'
                  : 'header-assistant-pending'
              }
              onClick={assistantAction.onClick ?? undefined}
            >
              <Icon icon={Assistant} />
            </IconAction>
          ) : null}
          {/* The assistant and a space take no call. Outside the frame every
              other room starts it here, left of the search (D315) */}
          {assistant.isRoom(roomId) || isLanding ? null : (
            <CallButton
              roomId={roomId}
              isDirect={isDirect}
              isButtonHidden={isEmbedded}
              mayStart={mayPost}
            />
          )}
          {isEmbedded || isInMenu ? null : (
            <IconAction
              label={t('info.search')}
              data-testid="header-search"
              onClick={onSearch}
            >
              <Icon icon={Magnifier} />
            </IconAction>
          )}
          {isEmbedded || !view ? null : (
            <RoomHeaderMenu
              roomId={roomId}
              isDirect={isDirect}
              peerId={peerId}
              name={view.info.name}
              {...(isInMenu ? { onSearch, assistant: assistantAction } : {})}
              addContact={addContact.menuAction}
              onOpenInfo={() => {
                if (!isInfoOpen) onToggleInfo()
              }}
              onOpenProfile={userId => {
                onOpenProfile(userId, 'header_menu')
              }}
            />
          )}
          {/* Inside Twake Space the header has no title to press */}
          {isEmbedded ? (
            <IconAction
              label={isInfoOpen ? t('info.hide') : t('info.show')}
              data-testid="info-toggle"
              aria-pressed={isInfoOpen}
              onClick={onToggleInfo}
              // As the same button of the Feed of Twake Space
              color="inherit"
            >
              <Icon icon={SidePanel} size={20} />
            </IconAction>
          ) : null}
        </>
      }
    />
  )

  // One bar of notices under the header, the most urgent first (D356)
  const consentBanners = useAssistantConsentBanners({
    isOn: isEncryptedRoom,
    roomId,
    consent: assistantConsent,
    members: roomMembers,
    myBotId: myBot?.userId ?? null,
    ...(canAskForAssistant
      ? {
          onInviteOwn: () => {
            app.tracking.trackUiAction({
              name: 'assistant_privacy_opened',
              roomId,
              input: 'pointer'
            })
            setIsAssistantPrivacyOpen(true)
          }
        }
      : {})
  })

  // Created, joined…, or the link to the older room: the card of an empty
  // conversation goes in the flow under them, near the composer, never over
  // them (D586). With nothing in the timeline it stays centred over it
  const isCardInline = (view?.lines.length ?? 0) > 0 || predecessor !== null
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
    ) : view && !isEmbedded && assistant.isRoom(roomId) ? (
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
      {searchMatches ? (
        <SearchMatchBar
          query={searchMatches.query}
          position={
            matchIndex === -1
              ? t('chat.searchCount', {
                  smart_count: searchMatches.messageIds.length
                })
              : t('chat.searchPosition', {
                  index: matchIndex + 1,
                  count: searchMatches.messageIds.length
                })
          }
          olderLabel={t('chat.searchOlder')}
          newerLabel={t('chat.searchNewer')}
          closeLabel={t('chat.searchClose')}
          onOlder={
            matchIndex < searchMatches.messageIds.length - 1
              ? () => {
                  goToMatch(matchIndex + 1, 'older')
                }
              : null
          }
          onNewer={
            matchIndex > 0
              ? () => {
                  goToMatch(matchIndex - 1, 'newer')
                }
              : null
          }
          onClose={() => {
            setRoomSearchMatches(accountKey, roomId, null)
            // The search ends: its message no longer holds the conversation
            setLinkedId(null)
            setSearchParams(params => {
              params.delete('event')
              params.delete('q')
              return params
            })
          }}
        />
      ) : null}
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
              myBotId={myBot?.userId ?? null}
            />
          ) : null}
          <IdentityLines roomId={roomId} myBotId={myBot?.userId ?? null} />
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
