import { type ReactElement, type ReactNode } from 'react'

import { CenteredState } from '@/ds/CenteredState/CenteredState'
import { SplashLoader } from '@/ds/SplashLoader/SplashLoader'

import { useI18n } from './useI18n'

export function SignedInFrame({
  children
}: {
  children?: ReactNode
}): ReactElement {
  const { t } = useI18n()
  return children ? (
    <CenteredState isPage>{children}</CenteredState>
  ) : (
    <SplashLoader label={t('common.loading')} data-testid="starting" />
  )
}
