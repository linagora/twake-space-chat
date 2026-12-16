import { useQuery } from '@tanstack/react-query'
import { type ReactElement, type ReactNode } from 'react'

import { Alert, Button, Typography } from '@linagora/twake-mui'

import { type InputMethod } from '@/application/analytics/events'
import { NameAvatar } from '@/ds/NameAvatar/NameAvatar'
import { PaneHeader } from '@/ds/PaneHeader/PaneHeader'
import { Stack } from '@/ds/Stack/Stack'

import { useChatApp } from '../chatAppContext'
import { useI18n } from '../useI18n'
import { ForumList } from './ForumList'
import { forumPostsQuery } from './queries'

/**
 * The centre of a forum room, in place of the conversation: the name of the
 * room and how many posts it holds, then the list (search, filters, sorts,
 * posts) with « New post ». While the posts are read it says it loads; a
 * failed read says so and offers « Retry ».
 *
 * How it works: the posts are one TanStack Query, shared with the open post
 * (`ForumPostPane`), so a vote shows in both. What is typed in the search,
 * the filter and the sort are local state of `ForumList`.
 *
 * Used by: ChatPane, for a room whose `isForum` is true.
 */
export function ForumView({
  roomId,
  roomName,
  openPostId,
  onOpenPost,
  navigation,
  onToggleInfo
}: {
  roomId: string
  roomName: string
  /** The post shown in the side pane, marked in the list. */
  openPostId: string | null
  onOpenPost: (postId: string, input: InputMethod) => void
  /** Before the title: the way back to the list on a phone. */
  navigation?: ReactNode
  /** A press on the title opens the info of the room. */
  onToggleInfo?: () => void
}): ReactElement {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const posts = useQuery(forumPostsQuery(app, accountKey, roomId))
  if (posts.isPending) {
    return (
      <Stack padding={3}>
        <Typography role="status" align="center" color="text.secondary">
          {t('common.loading')}
        </Typography>
      </Stack>
    )
  }
  return (
    <Stack grow>
      <PaneHeader
        level={1}
        focusKey={roomId}
        title={roomName}
        subtitle={
          posts.data
            ? t('forum.posts', { smart_count: posts.data.length })
            : undefined
        }
        avatar={<NameAvatar name={roomName} size={32} />}
        navigation={navigation}
        {...(onToggleInfo && {
          onTitleClick: onToggleInfo,
          titleActionLabel: t('info.show')
        })}
      />
      {posts.data ? (
        <ForumList
          roomId={roomId}
          posts={posts.data}
          openPostId={openPostId}
          onOpenPost={onOpenPost}
        />
      ) : (
        <Stack padding={2}>
          <Alert
            severity="error"
            role="alert"
            action={
              <Button
                data-testid="forum-retry"
                color="inherit"
                size="small"
                onClick={() => {
                  void posts.refetch()
                }}
              >
                {t('common.retry')}
              </Button>
            }
          >
            {t('forum.loadFailed')}
          </Alert>
        </Stack>
      )}
    </Stack>
  )
}
