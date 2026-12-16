import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState, type ReactElement } from 'react'

import { Alert, Button, Menu, MenuItem } from '@linagora/twake-mui'

import { FORUM_STATUSES, type ForumStatus } from '@/domain/forum'
import { Stack } from '@/ds/Stack/Stack'

import { useChatApp } from '../chatAppContext'
import { chatKeys } from '../queries'
import { useI18n } from '../useI18n'
import { forumKeys } from './queries'

/**
 * « Set the status »: a menu of the five statuses, for whoever the room lets
 * give one (the caller shows it to them alone). The new status is read back
 * with the posts, and the thread is read again for the notice the server adds.
 * Used by: ForumPostCard.
 */
export function StatusMenu({
  roomId,
  postId,
  status
}: {
  roomId: string
  postId: string
  /** The status the post has now, marked in the menu. */
  status: ForumStatus | null
}): ReactElement {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const queryClient = useQueryClient()
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const give = useMutation({
    mutationFn: async (next: ForumStatus) => {
      const result = await app.forum.setStatus(roomId, postId, next, 'pointer')
      if (!result.ok) throw new Error(result.error)
    },
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({
          queryKey: forumKeys.posts(accountKey, roomId)
        }),
        queryClient.invalidateQueries({
          queryKey: chatKeys.thread(accountKey, roomId, postId)
        })
      ])
  })
  return (
    <Stack gap={1}>
      <Button
        variant="text"
        data-testid="forum-status-menu"
        aria-haspopup="menu"
        onClick={event => {
          setAnchor(event.currentTarget)
        }}
      >
        {t('forum.setStatus')}
      </Button>
      <Menu
        anchorEl={anchor}
        open={anchor !== null}
        onClose={() => {
          setAnchor(null)
        }}
      >
        {FORUM_STATUSES.map(each => (
          <MenuItem
            key={each}
            data-testid={`forum-status-${each}`}
            selected={each === status}
            onClick={() => {
              setAnchor(null)
              give.mutate(each)
            }}
          >
            {t(`forum.status.${each}`)}
          </MenuItem>
        ))}
      </Menu>
      {give.isError ? (
        <Alert severity="error" role="alert">
          {t('forum.statusFailed')}
        </Alert>
      ) : null}
    </Stack>
  )
}
