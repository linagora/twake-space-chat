import { useQuery } from '@tanstack/react-query'
import { useEffect, type ReactElement } from 'react'

import { Cross, Icon } from '@linagora/twake-icons'
import { Alert, Button, Typography } from '@linagora/twake-mui'

import { mentionPattern } from '@/domain/mention'
import { Composer } from '@/ds/Composer/Composer'
import { findMentionQuery } from '@/ds/Composer/findMentionQuery'
import { IconAction } from '@/ds/IconAction/IconAction'
import { PaneHeader } from '@/ds/PaneHeader/PaneHeader'
import { RowsSkeleton } from '@/ds/RowsSkeleton/RowsSkeleton'
import { Stack } from '@/ds/Stack/Stack'

import { useChatApp } from '../chatAppContext'
import { pickedMentions } from '../pickedMentions'
import { useI18n } from '../useI18n'
import { useMemberSuggestions } from '../useMemberSuggestions'
import { ForumPostCard } from './ForumPostCard'
import { ForumReplies } from './ForumReplies'
import { forumPostsQuery } from './queries'
import { useForumReply } from './useForumReply'

/**
 * Another post opens on its top: the box that scrolls the pane is the one of
 * the shell, which outlives the pane, so it is brought back by hand. The title
 * has just taken the focus (PaneHeader, a child, runs first): its ancestors
 * are the boxes of the pane.
 */
function useScrolledToTop(postId: string): void {
  useEffect(() => {
    for (
      let node: Element | null = document.activeElement;
      node;
      node = node.parentElement
    ) {
      node.scrollTop = 0
    }
  }, [postId])
}

/**
 * A post of the forum, opened in the side pane (D3: a post is the root of a
 * thread): the post itself with its vote and status, then the replies of its
 * thread and the field that replies in it, never in the room.
 *
 * How it works: the post is found in the posts of the room (the query the
 * list reads, one cache); its replies are read from its thread, the status
 * notices the server adds among them, and the field under them replies in
 * that thread (`useForumReply`).
 *
 * Used by: RoomsScreen, in the side pane of a room whose `isForum` is true.
 */
export function ForumPostPane({
  roomId,
  postId,
  onClose
}: {
  roomId: string
  postId: string
  onClose: () => void
}): ReactElement {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const posts = useQuery(forumPostsQuery(app, accountKey, roomId))
  const post = posts.data?.find(each => each.id === postId)
  const { reply } = useForumReply(roomId, postId)
  const suggestMembers = useMemberSuggestions(roomId)
  useScrolledToTop(postId)
  return (
    <Stack grow>
      <PaneHeader
        focusKey={postId}
        title={post?.kind ? t(`forum.kind.${post.kind}`) : t('forum.post')}
        actions={
          <IconAction
            label={t('common.close')}
            data-testid="forum-post-close"
            onClick={onClose}
          >
            <Icon icon={Cross} />
          </IconAction>
        }
      />
      {post ? (
        <>
          <Stack grow scroll gap={1.5} paddingBottom={1.5}>
            <ForumPostCard roomId={roomId} post={post} />
            <ForumReplies roomId={roomId} postId={postId} />
          </Stack>
          <Stack paddingX={1.5} paddingBottom={1}>
            <Composer
              key={postId}
              plain
              placeholder={t('forum.reply')}
              attachLabel={t('chat.attach')}
              sendLabel={t('common.send')}
              triggers={[
                {
                  kind: 'mention',
                  find: findMentionQuery,
                  suggest: suggestMembers,
                  label: t('chat.mentionSuggestions')
                }
              ]}
              mentionPattern={mentionPattern}
              onSend={(text, picked) => {
                reply(text, pickedMentions(picked))
              }}
            />
          </Stack>
        </>
      ) : (
        <Missing
          isLoading={posts.isPending}
          isFailed={posts.isError}
          onRetry={() => {
            void posts.refetch()
          }}
        />
      )}
    </Stack>
  )
}

/** The post is being read, could not be, or is gone. */
function Missing({
  isLoading,
  isFailed,
  onRetry
}: {
  isLoading: boolean
  isFailed: boolean
  onRetry: () => void
}): ReactElement {
  const { t } = useI18n()
  if (isLoading) {
    return <RowsSkeleton label={t('common.loading')} />
  }
  if (isFailed) {
    return (
      <Stack padding={2}>
        <Alert
          severity="error"
          role="alert"
          action={
            <Button
              data-testid="forum-retry"
              color="inherit"
              size="small"
              onClick={onRetry}
            >
              {t('common.retry')}
            </Button>
          }
        >
          {t('forum.loadFailed')}
        </Alert>
      </Stack>
    )
  }
  return (
    <Stack padding={3}>
      <Typography color="text.secondary" data-testid="forum-post-missing">
        {t('forum.missing')}
      </Typography>
    </Stack>
  )
}
