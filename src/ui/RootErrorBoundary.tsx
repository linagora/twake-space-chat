import {
  Component,
  type ReactElement,
  type ReactNode,
  useEffect,
  useRef
} from 'react'

import { Button, Typography } from '@linagora/twake-mui'

import { reloadPage } from '@/app/reloadPage'
import { CenteredState } from '@/ds/CenteredState/CenteredState'

import { useI18n } from './useI18n'

/**
 * The screen shown instead of a white page; a function so that it can use
 * hooks. Its title takes the focus when it appears (a new view focuses its
 * title): `tabIndex={-1}` lets a heading hold it, `autoFocus` is refused.
 */
function CrashScreen(): ReactElement {
  const { t } = useI18n()
  const title = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    title.current?.focus({ preventScroll: true })
  }, [])
  return (
    <CenteredState isPage data-testid="crash-screen">
      <Typography variant="h3" component="h1" ref={title} tabIndex={-1}>
        {t('crash.title')}
      </Typography>
      <Typography variant="body2" color="text.secondary">
        {t('crash.text')}
      </Typography>
      <Button
        variant="contained"
        onClick={reloadPage}
        data-testid="crash-reload"
      >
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
