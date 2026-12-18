import { useQuery } from '@tanstack/react-query'
import { useEffect, useState, type ReactElement } from 'react'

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
import { showToast } from '../toasts'
import { useAttachmentSender } from '../useAttachmentSender'
import { useComposerStyle } from '../useComposerStyle'
import { useI18n } from '../useI18n'
import { useMemberSuggestions } from '../useMemberSuggestions'
import { ForumPostCard } from './ForumPostCard'
import { ForumReplies } from './ForumReplies'
import { forumPostsQuery } from './queries'
import { useForumReply } from './useForumReply'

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
  const composerStyle = useComposerStyle()
  useScrolledToTop(postId)
  const [sentCount, setSentCount] = useState(0)
  const files = useAttachmentSender(roomId, postId, problem => {
    if (problem) showToast({ message: problem, isError: true })
  })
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
          <Stack grow scroll gap={1.5} paddingY={2}>
            <ForumPostCard roomId={roomId} post={post} />
            <ForumReplies
              roomId={roomId}
              postId={postId}
              sentCount={sentCount}
            />
            {files.outgoing}
          </Stack>
          <Stack paddingX={1.5} paddingBottom={1}>
            <Composer
              key={postId}
              plain
              layout={composerStyle}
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
              attachments={files.composerAttachments}
              onAttach={file => {
                files.send([file])
              }}
              onSend={(text, picked) => {
                setSentCount(count => count + 1)
                if (files.composerAttachments) files.confirm(text, picked)
                else reply(text, pickedMentions(picked))
              }}
            />
            {files.viewer}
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
