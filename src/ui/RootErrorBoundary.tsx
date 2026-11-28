import {
  Component,
  type ReactElement,
  type ReactNode,
  useEffect,
  useRef,
  useState
} from 'react'

import { Button, Typography } from '@linagora/twake-mui'

import { reloadPage } from '@/app/reloadPage'
import { CenteredState } from '@/ds/CenteredState/CenteredState'

import { useI18n } from './useI18n'

/**
 * The screen shown instead of a white page; a function so that it can use
 * hooks. Its title takes the focus when it appears (a new view focuses its
 * title): `tabIndex={-1}` lets a heading hold it, `autoFocus` is refused.
 * With `onRetry` (a /config.json that did not answer, #1360) it says the
 * server did not answer and offers « Retry » in place of « Reload ». While
 * the retry runs the screen stays: the button is disabled, a status says
 * « Retrying… » and the focus goes back to the title (a disabled button
 * would drop it on the page body). A retry that fails (its promise
 * rejects) gives the button back; one that succeeds replaces the screen.
 *
 * Used by: RootErrorBoundary, `app/main.tsx` (the boot).
 */
export function CrashScreen({
  onRetry
}: {
  onRetry?: () => Promise<void>
}): ReactElement {
  const { t } = useI18n()
  const title = useRef<HTMLHeadingElement>(null)
  const [isRetrying, setIsRetrying] = useState(false)
  useEffect(() => {
    title.current?.focus({ preventScroll: true })
  }, [])
  const retry = (retryBoot: () => Promise<void>): void => {
    title.current?.focus({ preventScroll: true })
    setIsRetrying(true)
    retryBoot().catch(() => {
      setIsRetrying(false)
    })
  }
  return (
    <CenteredState isPage data-testid="crash-screen">
      <Typography variant="h3" component="h1" ref={title} tabIndex={-1}>
        {t('crash.title')}
      </Typography>
      <Typography variant="body2" color="text.secondary">
        {t(onRetry ? 'crash.unanswered' : 'crash.text')}
      </Typography>
      <Button
        variant="contained"
        disabled={isRetrying}
        onClick={
          onRetry
            ? () => {
                retry(onRetry)
              }
            : reloadPage
        }
        data-testid="crash-reload"
      >
        {t(onRetry ? 'crash.retry' : 'crash.reload')}
      </Button>
      {onRetry && (
        <Typography role="status" variant="body2">
          {isRetrying ? t('crash.retrying') : ''}
        </Typography>
      )}
    </CenteredState>
  )
}

/**
 * Catches an error thrown while rendering its children and shows `fallback`
 * in their place: by default the crash screen, which offers a reload instead
 * of a white page.
 *
 * How it works: an error boundary must be a class, since only a class has
 * `getDerivedStateFromError`. It reports nothing itself: React 19 already
 * hands a caught error to `onCaughtError` of `createRoot`, which feeds Sentry.
 *
 * Used by: `app/main.tsx`, inside the I18nProvider (the whole app);
 * MessageRun, around each message, so that one that fails to render leaves
 * the rest of the conversation usable (#1446).
 */
export class RootErrorBoundary extends Component<
  { children: ReactNode; fallback?: ReactNode },
  { hasCrashed: boolean }
> {
  override state = { hasCrashed: false }

  static getDerivedStateFromError(): { hasCrashed: boolean } {
    return { hasCrashed: true }
  }

  override render(): ReactNode {
    if (!this.state.hasCrashed) return this.props.children
    return this.props.fallback ?? <CrashScreen />
  }
}
