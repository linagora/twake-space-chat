import { Component, type ReactElement, type ReactNode } from 'react'

import { Button } from '@linagora/twake-mui'

import { reloadPage } from '@/app/reloadPage'
import { CenteredState } from '@/ds/CenteredState/CenteredState'

import { useI18n } from './useI18n'

/** The screen shown instead of a white page; a function so that it can use hooks. */
function CrashScreen(): ReactElement {
  const { t } = useI18n()
  return (
    <CenteredState
      isPage
      title={t('crash.title')}
      text={t('crash.text')}
      data-testid="crash-screen"
    >
      <Button variant="contained" onClick={reloadPage}>
        {t('crash.reload')}
      </Button>
    </CenteredState>
  )
}

/**
 * Catches an error thrown while rendering any part of the app and offers a
 * reload instead of a white page.
 *
 * How it works: an error boundary must be a class, since only a class has
 * `getDerivedStateFromError`. It reports nothing itself: React 19 already
 * hands a caught error to `onCaughtError` of `createRoot`, which feeds Sentry.
 *
 * Used by: `app/main.tsx`, inside the I18nProvider.
 */
export class RootErrorBoundary extends Component<
  { children: ReactNode },
  { hasCrashed: boolean }
> {
  override state = { hasCrashed: false }

  static getDerivedStateFromError(): { hasCrashed: boolean } {
    return { hasCrashed: true }
  }

  override render(): ReactNode {
    return this.state.hasCrashed ? <CrashScreen /> : this.props.children
  }
}
