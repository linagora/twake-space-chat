import { type UseQueryResult } from '@tanstack/react-query'
import { useRef, type ReactElement, type ReactNode } from 'react'

import { Box, Button, Typography } from '@linagora/twake-mui'

import { CenteredState } from '@/ds/CenteredState/CenteredState'
import { Loading } from '@/ds/Loading/Loading'

import { useI18n } from './useI18n'

/**
 * The list of the Members tab, followed by what stands for the members while
 * they are not there: a spinner while they load, or « could not be loaded »
 * (announced as an alert) with « Retry » when the load failed (#1361).
 *
 * Reads the state of the TanStack Query of the members, owned by the caller;
 * « Retry » calls its `refetch`, and the query refetches on its own when the
 * network is back. « Retry » disappears as it is pressed: the focus moves
 * first to the box around the list and the state, so that the keyboard stays
 * in the tab while it loads and once the members show. Used by: RoomMembers.
 */
export function MembersLoadState({
  members,
  children
}: {
  members: Pick<UseQueryResult, 'isPending' | 'isError' | 'isFetching'> & {
    refetch: () => unknown
  }
  /** The list, with the members once they are read. */
  children: ReactNode
}): ReactElement {
  const box = useRef<HTMLDivElement>(null)
  return (
    // Focused by script alone (tabIndex -1), as the list of ArchiveSettings
    <Box ref={box} tabIndex={-1}>
      {children}
      <LoadState
        members={members}
        onRetry={() => {
          box.current?.focus()
          void members.refetch()
        }}
      />
    </Box>
  )
}

function LoadState({
  members,
  onRetry
}: {
  members: Pick<UseQueryResult, 'isPending' | 'isError' | 'isFetching'>
  onRetry: () => void
}): ReactElement | null {
  const { t } = useI18n()
  // Shown again as loading while a retry runs
  if (members.isError && !members.isFetching)
    return (
      <CenteredState>
        <Typography role="alert" variant="body2" color="text.secondary">
          {t('members.loadFailed')}
        </Typography>
        <Button
          variant="outlined"
          data-testid="members-retry"
          onClick={onRetry}
        >
          {t('common.retry')}
        </Button>
      </CenteredState>
    )
  if (members.isPending || members.isError)
    return <Loading label={t('common.loading')} />
  return null
}
