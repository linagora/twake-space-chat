import { type UseQueryResult } from '@tanstack/react-query'
import { useRef, type ReactElement, type ReactNode } from 'react'

import { Box, Button, Typography } from '@linagora/twake-mui'

import { CenteredState } from '@/ds/CenteredState/CenteredState'
import { Loading } from '@/ds/Loading/Loading'

import { useI18n } from './useI18n'

export function MembersLoadState({
  members,
  children
}: {
  members: Pick<UseQueryResult, 'isPending' | 'isError' | 'isFetching'> & {
    refetch: () => unknown
  }
  children: ReactNode
}): ReactElement {
  const box = useRef<HTMLDivElement>(null)
  return (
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
