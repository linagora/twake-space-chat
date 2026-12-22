import { type ReactElement } from 'react'

import { RowsSkeleton } from '@/ds/RowsSkeleton/RowsSkeleton'

import { useI18n } from '../useI18n'

export function ForumSkeleton(): ReactElement {
  const { t } = useI18n()
  return <RowsSkeleton label={t('common.loading')} />
}
