import { type ReactElement } from 'react'

import { Button, Typography } from '@linagora/twake-mui'

import { Stack } from '@/ds/Stack/Stack'

import { useI18n } from './useI18n'

export function ShowMore({
  'data-testid': testId,
  hasFailed,
  onClick
}: {
  'data-testid': string
  hasFailed: boolean
  onClick: () => void
}): ReactElement {
  const { t } = useI18n()
  return (
    <Stack align="start" paddingX={1.5}>
      {hasFailed ? (
        <Typography variant="caption" color="error" role="alert">
          {t('info.searchMoreFailed')}
        </Typography>
      ) : null}
      <Button size="small" data-testid={testId} onClick={onClick}>
        {t('roomLine.showMore')}
      </Button>
    </Stack>
  )
}
