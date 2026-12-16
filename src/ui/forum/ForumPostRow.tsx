import { type ReactElement } from 'react'

import { Typography } from '@linagora/twake-mui'

import { type ForumPost } from '@/domain/forum'
import { NameAvatar } from '@/ds/NameAvatar/NameAvatar'
import { PostRow } from '@/ds/PostRow/PostRow'
import { Stack } from '@/ds/Stack/Stack'
import { UserText } from '@/ds/UserText/UserText'
import { VoteButton } from '@/ds/VoteButton/VoteButton'

import { formatListTime } from '../format'
import { useI18n } from '../useI18n'
import { PostChips } from './ForumChips'

/**
 * One post of the list: its vote, then a row that opens it (kind, status,
 * title, excerpt, author · replies · date).
 * Used by: ForumList.
 */
export function ForumPostRow({
  post,
  isOpen,
  onOpen,
  onVote
}: {
  post: ForumPost
  isOpen: boolean
  onOpen: () => void
  onVote: () => void
}): ReactElement {
  const { t, lang } = useI18n()
  return (
    <PostRow
      data-testid="forum-post-open"
      isOpen={isOpen}
      onOpen={onOpen}
      lead={
        <VoteButton
          data-testid="forum-vote"
          count={post.votes}
          isVoted={post.voted}
          label={t('forum.vote', { title: post.title })}
          onToggle={onVote}
        />
      }
    >
      <Stack gap={0.5} grow>
        <PostChips kind={post.kind} status={post.status} />
        <Typography
          variant="subtitle1"
          component="p"
          data-testid="forum-post-title"
        >
          <UserText>{post.title}</UserText>
        </Typography>
        {post.body ? (
          <Typography variant="body2" color="text.secondary" noWrap>
            {post.body}
          </Typography>
        ) : null}
        <Stack direction="row" gap={0.75} align="center">
          <NameAvatar name={post.authorName} size={20} />
          <Typography variant="caption" color="text.secondary">
            {[
              post.authorName,
              t('forum.replies', { smart_count: post.replyCount }),
              formatListTime(post.lastActivityAt, Date.now(), lang)
            ].join(' · ')}
          </Typography>
        </Stack>
      </Stack>
    </PostRow>
  )
}
