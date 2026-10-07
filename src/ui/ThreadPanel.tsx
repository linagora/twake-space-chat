import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Fragment, useEffect, useRef, useState, type ReactElement } from 'react'

import { CheckCircle, Cross, Dash, Dots, Icon, Up } from '@linagora/twake-icons'
import {
  CircularProgress,
  LinearProgress,
  Menu,
  MenuItem,
  Typography
} from '@linagora/twake-mui'

import { type ThreadPref } from '@/domain/threadFollow'
import { Composer } from '@/ds/Composer/Composer'
import { DayDivider } from '@/ds/DayDivider/DayDivider'
import { DropZone } from '@/ds/DropZone/DropZone'
import { FloatingWindow } from '@/ds/FloatingWindow/FloatingWindow'
import { IconAction } from '@/ds/IconAction/IconAction'
import { LiveStatus } from '@/ds/LiveStatus/LiveStatus'
import { PaneHeader } from '@/ds/PaneHeader/PaneHeader'
import { ResolvedMark } from '@/ds/ResolvedMark/ResolvedMark'
import { Stack } from '@/ds/Stack/Stack'
import { Timeline } from '@/ds/Timeline/Timeline'

import { MessageItem, startsDay, startsGroup } from './MessageItem'
import { useChatApp } from './chatAppContext'
import { composerFormatting } from './composerFormatting'
import { describeError } from './describeError'
import { draftKey } from './drafts'
import { emojiCategories, emojiSuggestions } from './emojis'
import { formatDay } from './format'
import { chatKeys } from './queries'
import { useAttachmentSender } from './useAttachmentSender'
import { useCommandSuggestions } from './useCommandSuggestions'
import { useDrivePicker } from './useDrivePicker'
import { useGifPicker } from './useGifPicker'
import { useI18n } from './useI18n'
import { useMemberSuggestions } from './useMemberSuggestions'
import { useMessageActions } from './useMessageActions'
import { useScribe } from './useScribe'

/**
 * A thread in a window over the room (DECISION.md D3): it folds down to its
 * header, or closes.
 */
export function ThreadPanel({
  roomId,
  threadId,
  onClose,
  onOpenProfile
}: {
  roomId: string
  threadId: string
  onClose: () => void
  onOpenProfile: (userId: string, source: 'author' | 'mention') => void
}): ReactElement {
  const { t, lang } = useI18n()
  const [isMinimized, setIsMinimized] = useState(false)
  const [menu, setMenu] = useState<HTMLElement | null>(null)
  const { app, accountKey } = useChatApp()
  const scroller = useRef<HTMLDivElement>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const queryClient = useQueryClient()
  const resolutionKey = ['thread-resolution', accountKey, roomId, threadId]
  const { data: resolution } = useQuery({
    queryKey: resolutionKey,
    queryFn: () => app.fetchThreadResolution(roomId, threadId)
  })
  const isResolved = resolution?.isResolved ?? false
  const followKey = ['thread-follow', accountKey, roomId, threadId]
  const { data: follow } = useQuery({
    queryKey: followKey,
    queryFn: () => app.fetchThreadFollow(roomId, threadId)
  })
  const choose = (pref: ThreadPref): void => {
    setMenu(null)
    void (async () => {
      const result = await app.saveThreadPref(roomId, threadId, pref, 'pointer')
      if (!result.ok) {
        setProblem(t('chat.threadFollowFailed'))
        return
      }
      // The sync brings the state back; show it at once
      queryClient.setQueryData(followKey, {
        isFollowing: pref !== 'unfollow',
        isMuted: pref === 'mute'
      })
      // The threads of the room and the activity view read the same choice
      void queryClient.invalidateQueries({
        queryKey: chatKeys.threads(accountKey, roomId)
      })
      void queryClient.invalidateQueries({ queryKey: ['activity', accountKey] })
    })()
  }
  const { data: messages } = useQuery({
    queryKey: ['thread', accountKey, roomId, threadId],
    queryFn: () => app.fetchThreadMessages(roomId, threadId)
  })

  const lastId = messages?.at(-1)?.id
  useEffect(() => {
    const element = scroller.current
    if (element) element.scrollTop = element.scrollHeight
  }, [lastId])

  // Replies of a thread follow each other: no quote inside it
  const botCommands = useCommandSuggestions(roomId)
  const messageActions = useMessageActions(
    roomId,
    setProblem,
    async (text, _replyToId, mentions) => {
      setProblem(null)
      const result = await app.replyInThread(
        roomId,
        threadId,
        text,
        'keyboard',
        mentions,
        botCommands.commands
      )
      if (!result.ok) {
        setProblem(
          t('chat.sendFailed', { reason: describeError(t, result.error) })
        )
      }
    },
    false,
    draftKey(roomId, threadId)
  )

  const attachments = useAttachmentSender(roomId, threadId, setProblem)
  const drive = useDrivePicker(
    roomId,
    files => {
      attachments.send(files)
    },
    messages !== undefined
  )
  const scribe = useScribe(roomId)
  const gif = useGifPicker(roomId, threadId, setProblem)
  // A file or a GIF going out: they share the progress bar
  const upload = attachments.isSending
    ? attachments
    : gif.isSending
      ? gif
      : null
  const suggestMembers = useMemberSuggestions(roomId)

  return (
    <FloatingWindow
      label={t('chat.thread')}
      isMinimized={isMinimized}
      data-testid="thread-panel"
      header={
        <PaneHeader
          focusKey={threadId}
          title={t('chat.thread')}
          titleMark={
            isResolved ? (
              <ResolvedMark label={t('chat.threadResolved')} />
            ) : undefined
          }
          subtitle={messages?.[0]?.text}
          actions={
            <>
              {resolution?.canChange && !isMinimized ? (
                <IconAction
                  label={
                    isResolved
                      ? t('chat.reopenThread')
                      : t('chat.markThreadResolved')
                  }
                  data-testid="thread-resolve"
                  onClick={() => {
                    void (async () => {
                      const result = await app.saveThreadResolved(
                        roomId,
                        threadId,
                        !isResolved,
                        'pointer'
                      )
                      if (!result.ok) {
                        setProblem(t('chat.threadResolveFailed'))
                        return
                      }
                      // The sync brings the state back; show it at once
                      queryClient.setQueryData(resolutionKey, {
                        ...resolution,
                        isResolved: !isResolved
                      })
                    })()
                  }}
                >
                  <Icon icon={CheckCircle} />
                </IconAction>
              ) : null}
              {/* Follow and mute: rarer, in the menu */}
              {follow && !isMinimized ? (
                <IconAction
                  label={t('chat.moreActions')}
                  aria-haspopup="menu"
                  aria-expanded={menu !== null}
                  data-testid="thread-menu"
                  onClick={event => {
                    setMenu(event.currentTarget)
                  }}
                >
                  <Icon icon={Dots} />
                </IconAction>
              ) : null}
              <IconAction
                label={
                  isMinimized
                    ? t('chat.restoreThread')
                    : t('chat.minimizeThread')
                }
                data-testid="thread-minimize"
                onClick={() => {
                  app.trackUiAction({
                    name: 'thread_window_minimized',
                    roomId,
                    isMinimized: !isMinimized,
                    input: 'pointer'
                  })
                  setIsMinimized(!isMinimized)
                }}
              >
                <Icon icon={isMinimized ? Up : Dash} />
              </IconAction>
              <IconAction label={t('common.close')} onClick={onClose}>
                <Icon icon={Cross} />
              </IconAction>
            </>
          }
        />
      }
    >
      {follow ? (
        <Menu
          anchorEl={menu}
          open={menu !== null}
          onClose={() => {
            setMenu(null)
          }}
        >
          <MenuItem
            data-testid="thread-follow"
            onClick={() => {
              choose(follow.isFollowing ? 'unfollow' : 'follow')
            }}
          >
            {follow.isFollowing
              ? t('chat.unfollowThread')
              : t('chat.followThread')}
          </MenuItem>
          {follow.isFollowing ? (
            <MenuItem
              data-testid="thread-mute"
              onClick={() => {
                choose(follow.isMuted ? 'follow' : 'mute')
              }}
            >
              {follow.isMuted ? t('chat.unmuteThread') : t('chat.muteThread')}
            </MenuItem>
          ) : null}
        </Menu>
      ) : null}
      <DropZone label={t('chat.dropToSend')} onDrop={attachments.send}>
        <Stack grow>
          <Timeline
            label={t('chat.threadTimeline')}
            scroller={scroller}
            onScroll={() => undefined}
          >
            {messages === undefined ? (
              <Stack align="center" padding={3}>
                <CircularProgress aria-label={t('common.loading')} />
              </Stack>
            ) : null}
            {messages?.map((message, index) => (
              <Fragment key={message.id}>
                {startsDay(messages, index) ? (
                  <DayDivider
                    label={formatDay(message.sentAt, Date.now(), lang)}
                  />
                ) : null}
                <MessageItem
                  roomId={roomId}
                  message={message}
                  isFirstOfGroup={startsGroup(messages, index)}
                  actions={messageActions.actionsFor(message)}
                  onOpenProfile={onOpenProfile}
                />
              </Fragment>
            ))}
          </Timeline>
          {/* Said when a file starts going out (WCAG 4.1.3) */}
          <LiveStatus text={upload ? t('chat.sendingFile') : ''} />
          {upload ? (
            <LinearProgress
              variant={
                upload.progress === null ? 'indeterminate' : 'determinate'
              }
              value={upload.progress ?? undefined}
              aria-label={t('chat.sendingFile')}
              data-testid="upload-progress"
            />
          ) : null}
          {problem ? (
            <Stack paddingX={2}>
              <Typography variant="body2" color="error" role="alert">
                {problem}
              </Typography>
            </Stack>
          ) : null}
          <Composer
            key={messageActions.composer.key}
            placeholder={t('chat.replyInThread')}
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
            scribe={scribe.composer}
            emoji={{
              buttonLabel: t('emoji.insert'),
              pickerLabel: t('emoji.picker'),
              categories: emojiCategories(t),
              labelFor: emoji => t('emoji.insertOne', { emoji })
            }}
            onTextChange={messageActions.composer.onTextChange}
            onEditLast={() =>
              messageActions.composer.editLatest(messages ?? [])
            }
            onAttach={file => {
              attachments.send([file])
            }}
            drive={drive.button}
            gif={gif.button}
          />
          {messageActions.dialog}
          {attachments.dialog}
          {drive.dialog}
          {scribe.dialog}
          {gif.dialog}
        </Stack>
      </DropZone>
    </FloatingWindow>
  )
}
