import { useState, type ReactElement } from 'react'

import { Button, Menu, MenuItem } from '@linagora/twake-mui'

import { FORUM_STATUSES, type ForumStatus } from '@/domain/forum'
import { Stack } from '@/ds/Stack/Stack'

import { useI18n } from '../useI18n'
import { useForumStatus } from './useForumStatus'

export function StatusMenu({
  roomId,
  postId,
  status
}: {
  roomId: string
  postId: string
  status: ForumStatus | null
}): ReactElement {
  const { t } = useI18n()
  const { give } = useForumStatus(roomId, postId)
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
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
              give(each)
            }}
          >
            {t(`forum.status.${each}`)}
          </MenuItem>
        ))}
      </Menu>
    </Stack>
  )
}
