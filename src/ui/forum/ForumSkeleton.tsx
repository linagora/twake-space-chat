import { type ReactElement } from 'react'

import { RowsSkeleton } from '@/ds/RowsSkeleton/RowsSkeleton'

import { useI18n } from '../useI18n'

/**
 * What the forum screens show while their chunk is fetched: the shimmer of a
 * list, announced as « Loading ».
 * Used by: lazyPanels (the fallback of ForumView and ForumPostPane).
 */
export function ForumSkeleton(): ReactElement {
  const { t } = useI18n()
  return <RowsSkeleton label={t('common.loading')} />
}
