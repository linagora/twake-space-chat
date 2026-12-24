import { type ReactElement } from 'react'

import { Button, Typography } from '@linagora/twake-mui'

import { Stack } from '@/ds/Stack/Stack'

import { useI18n } from './useI18n'

export function ShowMore({
  'data-testid': testId,
  hasFailed,
  onClick,
  paddingX
}: {
  'data-testid': string
  hasFailed: boolean
  onClick: () => void
  paddingX?: number
}): ReactElement {
  const { t } = useI18n()
  return (
    <Stack align="start" gap={0.5} paddingX={paddingX}>
      {hasFailed ? (
        // The padding of a small button: the error starts where its label does
        <Stack paddingX={2}>
          <Typography variant="caption" color="error" role="alert">
            {t('info.searchMoreFailed')}
          </Typography>
        </Stack>
      ) : null}
      <Button size="small" data-testid={testId} onClick={onClick}>
        {t('roomLine.showMore')}
      </Button>
    </Stack>
  )
}
