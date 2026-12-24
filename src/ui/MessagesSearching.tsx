import { type ReactElement } from 'react'

import { CircularProgress } from '@linagora/twake-mui'

import { Stack } from '@/ds/Stack/Stack'

import { useI18n } from './useI18n'

export function MessagesSearching({
  'data-testid': testId
}: {
  'data-testid': string
}): ReactElement {
  const { t } = useI18n()
  // As high as the line of text of the empty list: a quick answer moves nothing
  return (
    <Stack align="center" padding={2} data-testid={testId}>
      <CircularProgress size={20} aria-label={t('common.loading')} />
    </Stack>
  )
}
