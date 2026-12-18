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
