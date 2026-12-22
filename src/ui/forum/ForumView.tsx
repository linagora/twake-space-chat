import { useQuery } from '@tanstack/react-query'
import { type ReactElement, type ReactNode } from 'react'

import { Alert, Button } from '@linagora/twake-mui'

import { type InputMethod } from '@/application/analytics/events'
import { MAIN_TIMELINE } from '@/domain/readState'
import { NameAvatar } from '@/ds/NameAvatar/NameAvatar'
import { PaneHeader } from '@/ds/PaneHeader/PaneHeader'
import { RowsSkeleton } from '@/ds/RowsSkeleton/RowsSkeleton'
import { Stack } from '@/ds/Stack/Stack'

import { useChatApp } from '../chatAppContext'
import { useI18n } from '../useI18n'
import { ForumList } from './ForumList'
import { forumPostsQuery } from './queries'
import { useReadForum } from './useReadForum'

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
  openPostId: string | null
  onOpenPost: (postId: string, input: InputMethod) => void
  navigation?: ReactNode
  onToggleInfo?: () => void
}): ReactElement {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const posts = useQuery(forumPostsQuery(app, accountKey, roomId))
  useReadForum(roomId, MAIN_TIMELINE, posts.data)
  if (posts.isPending) {
    return <RowsSkeleton label={t('common.loading')} />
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
