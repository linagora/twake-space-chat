import { type ReactElement } from 'react'

import { Chip } from '@linagora/twake-mui'

import { type ForumKind, type ForumStatus } from '@/domain/forum'
import { Stack } from '@/ds/Stack/Stack'

import { useI18n } from '../useI18n'

const STATUS_COLOR = {
  review: 'default',
  confirmed: 'warning',
  planned: 'info',
  in_progress: 'secondary',
  done: 'success'
} as const satisfies Record<ForumStatus, string>

export function KindChip({
  kind
}: {
  kind: ForumKind | null
}): ReactElement | null {
  const { t } = useI18n()
  if (kind === null) return null
  return (
    <Chip
      size="small"
      variant="outlined"
      color={kind === 'bug' ? 'error' : 'primary'}
      label={t(`forum.kind.${kind}`)}
      data-testid="forum-post-kind"
    />
  )
}

export function StatusChip({
  status
}: {
  status: ForumStatus | null
}): ReactElement | null {
  const { t } = useI18n()
  if (status === null) return null
  return (
    <Chip
      size="small"
      color={STATUS_COLOR[status]}
      label={t(`forum.status.${status}`)}
      data-testid="forum-post-status"
    />
  )
}

export function PostChips({
  kind,
  status
}: {
  kind: ForumKind | null
  status: ForumStatus | null
}): ReactElement {
  return (
    <Stack direction="row" gap={0.75} align="center">
      <KindChip kind={kind} />
      <StatusChip status={status} />
    </Stack>
  )
}

/** The free tags of a post, in the order the author gave them. */
export function TagChips({
  tags
}: {
  tags: readonly string[]
}): ReactElement | null {
  if (tags.length === 0) return null
  return (
    <Stack direction="row" gap={0.75} align="center" wrap>
      {tags.map(tag => (
        <Chip
          key={tag}
          size="small"
          variant="outlined"
          label={tag}
          data-testid="forum-post-tag"
        />
      ))}
    </Stack>
  )
}
