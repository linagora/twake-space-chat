import { type UseQueryResult } from '@tanstack/react-query'
import { type ReactElement } from 'react'

import { Button } from '@linagora/twake-mui'

import { CenteredState } from '@/ds/CenteredState/CenteredState'
import { Loading } from '@/ds/Loading/Loading'

import { useI18n } from './useI18n'

/**
 * What the Members tab shows in place of the members while they are not
 * there: a spinner while they load, or « could not be loaded » with « Retry »
 * when the load failed (#1361). Nothing once they are read.
 *
 * Reads the state of the TanStack Query of the members, owned by the caller;
 * « Retry » calls its `refetch`, and the query refetches on its own when the
 * network is back. Used by: RoomMembers.
 */
export function MembersLoadState({
  members
}: {
  members: Pick<UseQueryResult, 'isPending' | 'isError' | 'isFetching'> & {
    refetch: () => unknown
  }
}): ReactElement | null {
  const { t } = useI18n()
  // Shown again as loading while a retry runs
  if (members.isError && !members.isFetching)
    return (
      <CenteredState text={t('members.loadFailed')}>
        <Button
          variant="outlined"
          data-testid="members-retry"
          onClick={() => {
            void members.refetch()
          }}
        >
          {t('common.retry')}
        </Button>
      </CenteredState>
    )
  if (members.isPending || members.isError)
    return <Loading label={t('common.loading')} />
  return null
}
