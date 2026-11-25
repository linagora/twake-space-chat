import { useQuery } from '@tanstack/react-query'
import { useId, type ReactElement } from 'react'

import {
  Button,
  DialogContent,
  DialogContentText,
  ListItem,
  ListItemText
} from '@linagora/twake-mui'

import { type InputMethod } from '@/application/analytics/events'
import { type ThreadSummary } from '@/domain/thread'
import { EmptyState } from '@/ds/EmptyState/EmptyState'
import { ListDialog } from '@/ds/ListDialog/ListDialog'
import { ListRowButton, ListRows } from '@/ds/ListRow/ListRow'
import { Loading } from '@/ds/Loading/Loading'

import { ClosableDialogTitle } from './ClosableDialogTitle'
import { useChatApp } from './chatAppContext'
import { channelThreadsQuery, chatViewQuery } from './queries'
import { type Translate, useI18n } from './useI18n'

/**
 * The dialog « Move to thread » of a message that has no thread to go to by
 * itself (it quotes nothing, or a deleted message): it lists the threads of
 * the room, most recently active first, the one rooted on the message itself
 * left out, and hands the one chosen to `onPick`. The cross of its title (as
 * its sibling MoveToSpaceDialog), Escape and a click outside move nothing.
 *
 * How it works: the threads come from the TanStack Query cache of the room
 * (`channelThreadsQuery`, shared with the open question of the room), so a
 * room already shown opens the list at once; a failed read offers Retry. A
 * thread summary has no author: it is read from the root message in the
 * view of the room already loaded (`chatViewQuery`), and left out when the
 * root is older than that view. A twake-mui Dialog, so it renders on the
 * overlay of Twake Space inside the frame (SpaceOverlay, D111).
 *
 * Used by: useMoveToThread (MessageItem, the « … » menu of a message).
 */
export function MoveToThreadDialog({
  roomId,
  messageId,
  onPick,
  onClose
}: {
  roomId: string
  /** The message moved: a thread rooted on it is not offered. */
  messageId: string
  onPick: (threadId: string, input: InputMethod) => void
  onClose: () => void
}): ReactElement {
  const { t } = useI18n()
  const titleId = useId()
  return (
    <ListDialog
      paperTestId="move-to-thread-dialog"
      open
      size="small"
      aria-labelledby={titleId}
      onClose={onClose}
    >
      <ClosableDialogTitle id={titleId} onClose={onClose}>
        {t('chat.moveToThread')}
      </ClosableDialogTitle>
      <DialogContent dividers>
        <ThreadChoices roomId={roomId} messageId={messageId} onPick={onPick} />
      </DialogContent>
    </ListDialog>
  )
}

/** The body of the dialog: the threads, or why there are none to show. */
function ThreadChoices({
  roomId,
  messageId,
  onPick
}: {
  roomId: string
  messageId: string
  onPick: (threadId: string, input: InputMethod) => void
}): ReactElement {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const threads = useQuery(channelThreadsQuery(app, accountKey, roomId))
  const view = useQuery(chatViewQuery(app, accountKey, roomId))
  // Shown again as loading while a retry runs
  if (threads.isError && !threads.isFetching)
    return (
      <>
        <DialogContentText>
          {t('chat.moveToThreadLoadFailed')}
        </DialogContentText>
        <Button
          variant="outlined"
          data-testid="move-to-thread-retry"
          onClick={() => {
            void threads.refetch()
          }}
        >
          {t('common.retry')}
        </Button>
      </>
    )
  // The view of an open room is in the cache already: waiting for it names
  // the authors from the first render on
  if (!threads.data || view.isPending)
    return <Loading label={t('common.loading')} />
  const choices = threads.data.filter(thread => thread.threadId !== messageId)
  if (choices.length === 0)
    return (
      <EmptyState
        data-testid="move-to-thread-empty"
        image="/images/empty-chat.svg"
        title={t('chat.moveToThreadNoThreads')}
        isInline
      />
    )
  const authorOf = (threadId: string): string | undefined =>
    view.data?.messages.find(message => message.id === threadId)?.senderName
  return (
    <ListRows disablePadding>
      {choices.map(thread => (
        <ListItem key={thread.threadId} disablePadding>
          <ListRowButton
            data-testid="move-to-thread-option"
            onClick={event => {
              // The Enter of the keyboard clicks with `detail` 0
              onPick(thread.threadId, event.detail > 0 ? 'pointer' : 'keyboard')
            }}
          >
            <ListItemText
              primary={thread.title}
              secondary={describeThread(thread, authorOf(thread.threadId), t)}
            />
          </ListRowButton>
        </ListItem>
      ))}
    </ListRows>
  )
}

/** « Carol · 3 messages »: who started the thread, when known, and its size. */
function describeThread(
  thread: ThreadSummary,
  author: string | undefined,
  t: Translate
): string {
  const count = t('chat.messageCount', { smart_count: thread.replyCount })
  return author ? `${author} · ${count}` : count
}
