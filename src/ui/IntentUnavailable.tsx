import { type ReactElement } from 'react'

import { Alert, Button } from '@linagora/twake-mui'

import { Stack } from '@/ds/Stack/Stack'

import { useI18n } from './useI18n'

export function IntentUnavailable({
  message,
  onClose
}: {
  message: string
  onClose?: (() => void) | undefined
}): ReactElement {
  const { t } = useI18n()
  return (
    <Stack padding={2} gap={2} align="start">
      <Alert severity="error" role="alert">
        {message}
      </Alert>
      {onClose ? (
        <Button data-testid="intents-close" onClick={onClose}>
          {t('common.close')}
        </Button>
      ) : null}
    </Stack>
  )
}
