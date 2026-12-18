import { useQuery } from '@tanstack/react-query'
import { type ReactElement } from 'react'

import { Icon, Up } from '@linagora/twake-icons'
import { Button, Typography } from '@linagora/twake-mui'

import { type ForumPost } from '@/domain/forum'
import { NameAvatar } from '@/ds/NameAvatar/NameAvatar'
import { PanelSurface } from '@/ds/PanelCard/PanelCard'
import { Stack } from '@/ds/Stack/Stack'
import { UserText } from '@/ds/UserText/UserText'

import { useChatApp } from '../chatAppContext'
import { formatListTime } from '../format'
import { useI18n } from '../useI18n'
import { ForumAttachment } from './ForumAttachment'
import { PostChips, TagChips } from './ForumChips'
import { StatusMenu } from './StatusMenu'
import { canSetStatusQuery } from './queries'
import { useForumStatus } from './useForumStatus'
import { useForumVote } from './useForumVote'

export function ForumPostCard({
  roomId,
  post
}: {
  roomId: string
  post: ForumPost
}): ReactElement {
  const { t, lang } = useI18n()
  const { app, accountKey } = useChatApp()
  const { data: canSetStatus = false } = useQuery(
    canSetStatusQuery(app, accountKey, roomId)
  )
  const { vote } = useForumVote(roomId)
  const { give } = useForumStatus(roomId, post.id)
  return (
    <PanelSurface data-testid="forum-post-card">
      <Stack gap={1.25} paddingY={2}>
        <PostChips kind={post.kind} status={post.status} />
        <TagChips tags={post.tags} />
        <Typography variant="h5" component="h3">
          <UserText>{post.title}</UserText>
        </Typography>
        <Stack
          direction="row"
          gap={0.75}
          align="center"
          data-testid="forum-post-author"
        >
          <NameAvatar name={post.authorName} size={20} />
          <Typography variant="caption" color="text.secondary">
            {post.authorName} ·{' '}
            {formatListTime(post.createdAt, Date.now(), lang)}
          </Typography>
        </Stack>
        {post.body ? (
          <Typography variant="body2">
            <UserText>{post.body}</UserText>
          </Typography>
        ) : null}
        {post.image ? (
          <ForumAttachment
            roomId={roomId}
            messageId={post.id}
            attachment={post.image}
            caption={post.body || post.title}
            isBelowText={false}
          />
        ) : null}
        <Stack direction="row" gap={1} wrap>
          <Button
            variant={post.voted ? 'contained' : 'outlined'}
            data-testid="forum-me-too"
            aria-pressed={post.voted}
            startIcon={<Icon icon={Up} size={18} />}
            onClick={() => {
              vote(post)
            }}
          >
            {t('forum.meToo', { count: post.votes })}
          </Button>
          {canSetStatus && post.status !== 'done' ? (
            <Button
              variant="outlined"
              data-testid="forum-mark-done"
              onClick={() => {
                give('done')
              }}
            >
              {t('forum.markDone')}
            </Button>
          ) : null}
          {canSetStatus ? (
            <StatusMenu roomId={roomId} postId={post.id} status={post.status} />
          ) : null}
        </Stack>
      </Stack>
    </PanelSurface>
  )
}
