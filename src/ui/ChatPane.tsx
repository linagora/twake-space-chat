import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Fragment, useEffect, useRef, useState, type ReactElement } from 'react'
import { useSearchParams } from 'react-router'

import { Icon, Info, Magnifier } from '@linagora/twake-icons'
import {
  Alert,
  Button,
  CircularProgress,
  LinearProgress,
  Typography
} from '@linagora/twake-mui'

import { findFirstUnreadId } from '@/domain/message'
import { canPost } from '@/domain/room'
import { CallLayout } from '@/ds/CallLayout/CallLayout'
import { Composer, type ComposerSuggestion } from '@/ds/Composer/Composer'
import { DayDivider, NewMessagesDivider } from '@/ds/Divider/Divider'
import { DropZone } from '@/ds/DropZone/DropZone'
import { EmptyConversation } from '@/ds/EmptyConversation/EmptyConversation'
import { IconAction } from '@/ds/IconAction/IconAction'
import { LiveStatus } from '@/ds/LiveStatus/LiveStatus'
import { PaneHeader } from '@/ds/PaneHeader/PaneHeader'
import { PinnedBanner } from '@/ds/PinnedBanner/PinnedBanner'
import { SearchMatchBar } from '@/ds/SearchMatchBar/SearchMatchBar'
import { Stack } from '@/ds/Stack/Stack'
import { Timeline } from '@/ds/Timeline/Timeline'
import { TypingIndicator } from '@/ds/TypingIndicator/TypingIndicator'

import { BackToList, ListFoldButton } from './BackToList'
import {
  CallButton,
  CallView,
  OngoingCallBanner,
  useFullPageCall,
  useIsInCall
} from './Calls'
import { MessageItem, startsDay, startsGroup } from './MessageItem'
import { PersonAvatar } from './PersonAvatar'
import { PollDialog } from './PollDialog'
import { useChatApp } from './chatAppContext'
import { composerFormatting } from './composerFormatting'
import { describeError } from './describeError'
import { draftKey } from './drafts'
import { emojiCategories, emojiSuggestions } from './emojis'
import { formatDay } from './format'
import { chatKeys, chatViewQuery, roomListQuery } from './queries'
import { setRoomSearchMatches, useRoomSearchMatches } from './roomSearchMatches'
import { useAttachmentSender } from './useAttachmentSender'
import { useCommandSuggestions } from './useCommandSuggestions'
import { useDrivePicker } from './useDrivePicker'
import { useGifPicker } from './useGifPicker'
import { useI18n, type Translate } from './useI18n'
import { useMemberSuggestions } from './useMemberSuggestions'
import { useMessageActions } from './useMessageActions'
import { useIsMyAssistant } from './useMyBot'
import { useScribe } from './useScribe'
import { useStatus } from './useStatus'
import { useVoiceMessage } from './useVoiceMessage'

/** The size of an image file, null for any other file or one the browser cannot read. */
/** « Pierre is typing… », two names, then « Several people… ». */
function describeTyping(names: readonly string[], t: Translate): string | null {
  const [first, second] = names
  if (first === undefined) return null
  if (second === undefined) return t('chat.typingOne', { name: first })
  if (names.length === 2) return t('chat.typingTwo', { first, second })
  return t('chat.typingMany')
}

/** Pages of history read back at most to reach a linked message. */
const MAX_FOCUS_PAGES = 10
// Share of the history scrolled up past which the next page loads
const OLDER_AT_SCROLLED = 0.8
// A scroll this soon after the wheel, a touch, a key or the scroll bar is
// the reader's own
const READER_SCROLL_MS = 1000
const SCROLL_KEYS = new Set([
  'ArrowUp',
  'ArrowDown',
  'PageUp',
  'PageDown',
  'Home',
  'End',
  ' '
])
/**
 * Pages read back to reach a date (`?date=`), 30 messages each.
 * ponytail: the live timeline paged back; a timeline around the event of
 * `/timestamp_to_event` if users jump further than 600 messages
 */
const MAX_DATE_PAGES = 20
/** How long a room may take to arrive before it is called unknown. */
// ponytail: a fixed wait; the sync state of the room if it proves flaky
const SETTLE_MS = 4000

/** A link to a room this account cannot see: say so, offer to join. */
function RoomUnavailable({ roomId }: { roomId: string }): ReactElement {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const queryClient = useQueryClient()
  const join = useMutation({
    mutationFn: () => app.joinRoom(roomId, 'pointer'),
    onSuccess: result =>
      result.ok
        ? queryClient.invalidateQueries({
            predicate: query => query.queryKey[1] === accountKey
          })
        : undefined
  })
  return (
    <Stack
      padding={3}
      gap={2}
      align="center"
      textAlign="center"
      data-testid="room-unavailable"
    >
      <Typography variant="body1">{t('chat.unavailable')}</Typography>
      <Button
        variant="contained"
        disabled={join.isPending}
        onClick={() => {
          join.mutate()
        }}
      >
        {t('chat.tryJoin')}
      </Button>
      {join.data && !join.data.ok ? (
        <Typography variant="body2" color="error" role="alert">
          {t('chat.joinFailed')}
        </Typography>
      ) : null}
    </Stack>
  )
}

export function ChatPane({
  roomId,
  isInfoOpen,
  onToggleInfo,
  onSearch,
  onOpenThread,
  onOpenProfile,
  mentionInsertion,
  focusEventId,
  isListFolded,
  onToggleList,
  isEmbedded = false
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
  onToggleInfo: () => void
  /** The search of the room, in its info panel. */
  onSearch: () => void
  onOpenThread: (threadId: string) => void
  onOpenProfile: (
    userId: string,
    source: 'author' | 'mention' | 'warning'
  ) => void
  /** The message a link points to (`?event=`): scrolled to and highlighted. */
  focusEventId: string | null
  /** A person to mention, sent from their profile. */
  mentionInsertion: { id: number; suggestion: ComposerSuggestion } | null
}): ReactElement {
  const assistant = useIsMyAssistant()
  const { t, lang } = useI18n()
  const { app, accountKey, userId: ownUserId } = useChatApp()
  const queryClient = useQueryClient()
  // In a call, on a large screen: the call first, the conversation in a
  // column on its right (D8)
  const isInCall = useIsInCall(roomId)
  useFullPageCall(roomId, isEmbedded)
  const [isSettled, setIsSettled] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => {
      setIsSettled(true)
    }, SETTLE_MS)
    return () => {
      clearTimeout(timer)
    }
  }, [])
  const { data: view, isPending } = useQuery(
    chatViewQuery(app, accountKey, roomId)
  )
  const { data: rooms } = useQuery(roomListQuery(app, accountKey))
  const unread =
    rooms?.find(entry => entry.room.id === roomId)?.unread.unreadCount ?? 0
  // A broadcast room: only those of the level it asks may post, the others
  // get no field the server would refuse (403)
  const listedRoom = rooms?.find(entry => entry.room.id === roomId)?.room
  const { data: permissions } = useQuery({
    queryKey: ['permissions', accountKey, roomId],
    queryFn: () => app.fetchPermissions(roomId)
  })
  const mayPost =
    !listedRoom ||
    !permissions ||
    canPost(listedRoom, permissions.ownPowerLevel)
  // Between two people, the header says the status of the other (D54)
  const isDirect = listedRoom?.kind === 'direct'
  const { data: roomMembers = [] } = useQuery({
    queryKey: ['members', accountKey, roomId],
    enabled: isDirect,
    queryFn: () => app.fetchRoomMembers(roomId)
  })
  const peerStatus = useStatus(
    isDirect
      ? (roomMembers.find(member => member.userId !== ownUserId)?.userId ??
          null)
      : null
  )
  const [problem, setProblem] = useState<string | null>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const wasNearBottom = useRef(true)
  const lastMarked = useRef<string>('')
  // When the reader last moved the page themself: only their own scrolling
  // asks for older messages, never the reader put back where they were
  // after a page (which moved the timeline again, D19)
  const movedByReaderAt = useRef(0)
  useEffect(() => {
    const mark = (event: Event): void => {
      if (event instanceof KeyboardEvent && !SCROLL_KEYS.has(event.key)) return
      // The scroll bar is the timeline itself; a button in it is not
      if (
        event instanceof PointerEvent &&
        (event.buttons === 0 || event.target !== scroller.current)
      )
        return
      movedByReaderAt.current = Date.now()
    }
    const types = [
      'wheel',
      'touchmove',
      'keydown',
      'pointermove',
      'pointerdown'
    ]
    for (const type of types) {
      window.addEventListener(type, mark, { capture: true, passive: true })
    }
    return () => {
      for (const type of types) {
        window.removeEventListener(type, mark, { capture: true })
      }
    }
  }, [])

  const messages = view?.messages ?? []
  const lastId = messages.at(-1)?.id ?? ''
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

  // The open room is synced in full, even outside the room list window
  useEffect(() => {
    void app.openRoom(roomId, 'pointer')
  }, [app, roomId])

  // What was unread when the room opened keeps its separator after reading
  const [newSince, setNewSince] = useState<{
    roomId: string
    messageId: string | null
  } | null>(null)
  const firstNewId = newSince?.roomId === roomId ? newSince.messageId : null

  // Read what is on screen: once per new message, once the messages are in
  useEffect(() => {
    const key = `${lastId}:${String(unread)}`
    if (!view || unread === 0 || lastMarked.current === key) return
    lastMarked.current = key
    setNewSince(current =>
      current?.roomId === roomId
        ? current
        : { roomId, messageId: findFirstUnreadId(view.messages, unread) }
    )
    void app.markRoomAsRead(roomId, 'pointer')
  }, [app, roomId, lastId, unread, view])

  // Stay at the bottom while new messages arrive, unless the user scrolled up
  useEffect(() => {
    const element = scroller.current
    if (element && wasNearBottom.current)
      element.scrollTop = element.scrollHeight
  }, [messages.length, lastId])

  const loadOlder = useMutation({
    mutationFn: async () => {
      const element = scroller.current
      const before = element?.scrollHeight ?? 0
      wasNearBottom.current = false
      await app.loadOlderMessages(roomId, 'pointer')
      await queryClient.invalidateQueries({
        queryKey: chatKeys.chatView(accountKey, roomId)
      })
      // Keep the reader where they were
      requestAnimationFrame(() => {
        if (element) element.scrollTop = element.scrollHeight - before
      })
    }
  })

  // A linked message out of what is loaded: read the history back to it
  const focusTries = useRef(0)
  const isFocusLoaded = focusEventId
    ? messages.some(message => message.id === focusEventId)
    : false
  useEffect(() => {
    if (!focusEventId) return
    if (isFocusLoaded) {
      wasNearBottom.current = false
      document
        .getElementById(`message-${focusEventId}`)
        ?.scrollIntoView({ block: 'center' })
      return
    }
    if (
      view?.hasOlderMessages &&
      !loadOlder.isPending &&
      focusTries.current < MAX_FOCUS_PAGES
    ) {
      focusTries.current += 1
      loadOlder.mutate()
    }
  }, [focusEventId, isFocusLoaded, view?.hasOlderMessages, loadOlder])

  const describe = (error: string): string =>
    error === 'room_not_ready'
      ? t('chat.notReady')
      : t('chat.sendFailed', { reason: describeError(t, error) })

  const suggestMembers = useMemberSuggestions(roomId)
  const botCommands = useCommandSuggestions(roomId)
  // The only trust a room shows: something the user can act on
  const { data: identityWarnings = [] } = useQuery({
    queryKey: ['identityWarnings', accountKey, roomId],
    queryFn: () => app.fetchIdentityWarnings(roomId)
  })
  const { data: typingNames = [] } = useQuery({
    queryKey: ['typing', accountKey, roomId],
    queryFn: () => app.fetchTypingNames(roomId)
  })
  const typingLabel = describeTyping(typingNames, t)
  // Leaving the room stops « is typing » there
  useEffect(
    () => () => {
      app.notifyTyping(roomId, false)
    },
    [app, roomId]
  )

  const messageActions = useMessageActions(
    roomId,
    setProblem,
    async (text, replyToId, mentions) => {
      setProblem(null)
      wasNearBottom.current = true
      app.notifyTyping(roomId, false)
      const result = await app.sendMessage(
        roomId,
        text,
        'keyboard',
        replyToId,
        mentions,
        botCommands.commands
      )
      if (!result.ok) setProblem(describe(result.error))
    },
    // No reply, nor thread, where the user may not post
    mayPost,
    draftKey(roomId)
  )
  const attachments = useAttachmentSender(roomId, null, setProblem)
  const voice = useVoiceMessage(roomId, setProblem)
  const gif = useGifPicker(roomId, null, setProblem)
  // A file or a GIF going out: they share the progress bar
  const upload = attachments.isSending
    ? attachments
    : gif.isSending
      ? gif
      : null
  const [isPollOpen, setIsPollOpen] = useState(false)
  const [searchParams, setSearchParams] = useSearchParams()
  // « Go to a date »: read the history back to that day, then show its
  // first message as a linked one (`?event=`)
  const focusDate = searchParams.get('date')
  const dateTries = useRef(0)
  useEffect(() => {
    if (!focusDate || !view) return
    const start = new Date(`${focusDate}T00:00:00`).getTime()
    const oldest = view.messages[0]
    if (
      oldest &&
      oldest.sentAt > start &&
      view.hasOlderMessages &&
      dateTries.current < MAX_DATE_PAGES
    ) {
      if (!loadOlder.isPending) {
        dateTries.current += 1
        loadOlder.mutate()
      }
      return
    }
    dateTries.current = 0
    const target =
      view.messages.find(message => message.sentAt >= start) ??
      view.messages.at(-1)
    setSearchParams(target ? { event: target.id } : {}, { replace: true })
  }, [focusDate, view, loadOlder, setSearchParams])
  const { data: pins } = useQuery({
    queryKey: ['pins', accountKey, roomId],
    queryFn: () => app.fetchPins(roomId)
  })
  // Each click shows the next pinned message, from the last pinned
  const [pinIndex, setPinIndex] = useState(0)
  const pinned = pins?.messages ?? []
  const shownPin = pinned[pinIndex % Math.max(pinned.length, 1)]
  // A search of the room: the bar goes from one message found to the next
  const searchMatches = useRoomSearchMatches(accountKey, roomId)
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
    app.trackUiAction({
      name: 'search_match_moved',
      roomId,
      direction,
      input: 'pointer'
    })
  }
  const attach = (files: readonly File[]): void => {
    wasNearBottom.current = true
    attachments.send(files)
  }
  const drive = useDrivePicker(roomId, attach, !isPending && view !== undefined)
  // The AI never reads a private encrypted conversation (Clément, 2026-10-08)
  const scribe = useScribe(roomId, setProblem)
  const isPrivateEncrypted =
    listedRoom?.kind === 'direct' && listedRoom.isEncrypted === true

  return (
    <DropZone label={t('chat.dropToSend')} onDrop={attach}>
      <PaneHeader
        level={1}
        focusKey={roomId}
        isTitleHidden={isEmbedded}
        navigation={
          isEmbedded ? undefined : (
            <>
              <BackToList />
              {/* Only a call folds the list; the button brings it back */}
              {isInCall && (
                <ListFoldButton
                  isFolded={isListFolded}
                  onToggle={onToggleList}
                />
              )}
            </>
          )
        }
        avatar={
          view && !isEmbedded ? (
            <PersonAvatar
              name={view.info.name}
              mxcUrl={view.info.avatarUrl}
              size={40}
              isAssistant={assistant.isRoom(roomId)}
            />
          ) : null
        }
        // Never an empty heading (RGAA 9.1): the name of the list, then a
        // wait, until the room is read
        title={
          [view?.info.name, listedRoom?.name].find(Boolean) ??
          t('common.loading')
        }
        subtitle={
          view
            ? (peerStatus ??
              t('info.members', { smart_count: view.info.memberCount }))
            : undefined
        }
        actions={
          <>
            {isEmbedded ? null : (
              <IconAction
                label={t('info.search')}
                data-testid="header-search"
                onClick={onSearch}
              >
                <Icon icon={Magnifier} />
              </IconAction>
            )}
            {/* The assistant takes no call */}
            {assistant.isRoom(roomId) ? null : (
              <CallButton
                roomId={roomId}
                isDirect={
                  rooms?.find(entry => entry.room.id === roomId)?.room.kind ===
                  'direct'
                }
              />
            )}
            <IconAction
              label={isInfoOpen ? t('info.hide') : t('info.show')}
              aria-pressed={isInfoOpen}
              onClick={onToggleInfo}
            >
              <Icon icon={Info} />
            </IconAction>
          </>
        }
      />
      {shownPin ? (
        <PinnedBanner
          data-testid="pinned-banner"
          title={t('chat.pinnedOf', {
            index: (pinIndex % pinned.length) + 1,
            count: pinned.length
          })}
          text={shownPin.attachment?.name ?? shownPin.text}
          onClick={() => {
            setSearchParams({ event: shownPin.id })
            setPinIndex(index => index + 1)
            app.trackUiAction({
              name: 'pinned_message_opened',
              roomId,
              input: 'pointer'
            })
          }}
        />
      ) : null}
      <OngoingCallBanner
        roomId={roomId}
        isDirect={
          rooms?.find(entry => entry.room.id === roomId)?.room.kind === 'direct'
        }
      />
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
          }}
        />
      ) : null}
      <CallLayout isActive={isInCall} call={<CallView roomId={roomId} fills />}>
        <Timeline
          label={t('chat.timeline')}
          announcement={announcement}
          scroller={scroller}
          onScroll={isNearBottom => {
            wasNearBottom.current = isNearBottom
            // Read 80 % of the way up: the next page comes before the top
            const element = scroller.current
            if (
              element &&
              Date.now() - movedByReaderAt.current < READER_SCROLL_MS &&
              view?.hasOlderMessages &&
              !loadOlder.isPending &&
              element.scrollTop <
                (element.scrollHeight - element.clientHeight) *
                  (1 - OLDER_AT_SCROLLED)
            ) {
              loadOlder.mutate()
            }
          }}
        >
          {view?.hasOlderMessages ? (
            <Stack align="center" paddingY={1}>
              <Button
                size="small"
                // Not `disabled`: the button pressed keeps the focus of the
                // keyboard while the page loads (WCAG 2.4.3)
                aria-disabled={loadOlder.isPending}
                onClick={() => {
                  if (!loadOlder.isPending) loadOlder.mutate()
                }}
              >
                {t('chat.older')}
              </Button>
            </Stack>
          ) : null}
          {view === null && isSettled ? (
            <RoomUnavailable roomId={roomId} />
          ) : null}
          {isPending || (view === undefined && !isSettled) ? (
            <Stack align="center" padding={3}>
              <CircularProgress aria-label={t('common.loading')} />
            </Stack>
          ) : null}
          {view && messages.length === 0 ? (
            <EmptyConversation
              title={t('chat.noMessages')}
              hint={t('chat.noMessagesHint')}
              onClick={() => {
                document
                  .querySelector<HTMLElement>('[data-testid="composer-input"]')
                  ?.focus()
              }}
            />
          ) : null}
          {messages.map((message, index) => (
            <Fragment key={message.id}>
              {startsDay(messages, index) ? (
                <DayDivider
                  label={formatDay(message.sentAt, Date.now(), lang)}
                />
              ) : null}
              {message.id === firstNewId ? (
                <NewMessagesDivider label={t('chat.newMessages')} />
              ) : null}
              <MessageItem
                roomId={roomId}
                message={message}
                isFirstOfGroup={
                  message.id === firstNewId || startsGroup(messages, index)
                }
                onOpenThread={onOpenThread}
                onOpenProfile={onOpenProfile}
                isHighlighted={message.id === focusEventId}
                actions={messageActions.actionsFor(message)}
              />
            </Fragment>
          ))}
          {attachments.outgoing}
        </Timeline>
        {/* Said when a file starts going out (WCAG 4.1.3) */}
        <LiveStatus text={upload ? t('chat.sendingFile') : ''} />
        {/* An image shows its own progress, on itself */}
        {upload && !attachments.outgoing ? (
          <LinearProgress
            variant={upload.progress === null ? 'indeterminate' : 'determinate'}
            value={upload.progress ?? undefined}
            aria-label={t('chat.sendingFile')}
            data-testid="upload-progress"
          />
        ) : null}
        {/* The composer shows it on its edge */}
        {mayPost && !voice.recorder ? null : (
          <TypingIndicator label={typingLabel} />
        )}
        {identityWarnings.slice(0, 1).map(person => (
          <Alert
            key={person.userId}
            severity="warning"
            data-testid="identity-warning"
            action={
              <Button
                size="small"
                onClick={() => {
                  onOpenProfile(person.userId, 'warning')
                }}
              >
                {t('profile.show')}
              </Button>
            }
          >
            {t('profile.identityChanged', { name: person.name })}
          </Alert>
        ))}
        {problem ? (
          <Alert
            severity="warning"
            role="alert"
            onClose={() => {
              setProblem(null)
            }}
          >
            {problem}
          </Alert>
        ) : null}
        {mayPost && voice.recorder ? (
          voice.recorder
        ) : mayPost ? (
          <Composer
            key={messageActions.composer.key}
            insertion={mentionInsertion}
            placeholder={t('chat.composer')}
            attachLabel={t('chat.attach')}
            computerLabel={t('chat.attachComputer')}
            sendLabel={t('common.send')}
            context={messageActions.composer.context}
            initialText={messageActions.composer.initialText}
            onSend={messageActions.composer.onSend}
            suggest={suggestMembers}
            suggestionsLabel={t('chat.mentionSuggestions')}
            suggestCommands={
              botCommands.commands.length > 0 ? botCommands.suggest : undefined
            }
            commandsLabel={t('chat.commandSuggestions')}
            suggestEmojis={emojiSuggestions}
            emojisLabel={t('chat.emojiSuggestions')}
            formatting={composerFormatting(t, app, roomId)}
            typing={typingLabel}
            scribe={isPrivateEncrypted ? undefined : scribe}
            focusKey={roomId}
            emoji={{
              buttonLabel: t('emoji.insert'),
              pickerLabel: t('emoji.picker'),
              categories: emojiCategories(t),
              labelFor: emoji => t('emoji.insertOne', { emoji })
            }}
            onTextChange={text => {
              messageActions.composer.onTextChange(text)
              app.notifyTyping(roomId, text.trim() !== '')
            }}
            onEditLast={() => messageActions.composer.editLatest(messages)}
            onAttach={file => {
              attach([file])
            }}
            drive={drive.button}
            voice={voice.button}
            gif={gif.button}
            poll={
              app.createPoll
                ? {
                    label: t('poll.create'),
                    onClick: () => {
                      setIsPollOpen(true)
                    }
                  }
                : undefined
            }
          />
        ) : (
          <Stack paddingX={3} paddingY={2} data-testid="cannot-post">
            <Typography variant="body2" color="text.secondary">
              {t('chat.cannotPost')}
            </Typography>
          </Stack>
        )}
      </CallLayout>
      {messageActions.dialog}
      {attachments.dialog}
      {drive.dialog}
      {gif.dialog}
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
