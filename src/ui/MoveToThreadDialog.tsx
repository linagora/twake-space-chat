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

export function MoveToThreadDialog({
  roomId,
  messageId,
  onPick,
  onClose
}: {
  roomId: string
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

function describeThread(
  thread: ThreadSummary,
  author: string | undefined,
  t: Translate
): string {
  const count = t('chat.messageCount', { smart_count: thread.replyCount })
  return author ? `${author} · ${count}` : count
}
