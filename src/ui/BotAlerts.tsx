import { type ReactElement } from 'react'

import { Alert, Button } from '@linagora/twake-mui'

import { BOT_QUOTA } from '@/domain/botAccount'

import { botErrorKey } from './botErrorKey'
import { type BotNotice } from './useBotActions'
import { useI18n } from './useI18n'

/** What the last action of the list says: a failure, or the agent suspended. */
export function NoticeAlert({ notice }: { notice: BotNotice }): ReactElement {
  const { t } = useI18n()
  return 'error' in notice ? (
    <Alert severity="error" role="alert" data-testid="bots-error">
      {t(botErrorKey(notice.error), { max: BOT_QUOTA })}
    </Alert>
  ) : (
    <Alert severity="success" role="status" data-testid="bots-notice">
      {t('bots.suspended', { name: notice.suspended })}
    </Alert>
  )
}

/**
 * The supervision of a new bot failed, so its agent has no token yet:
 * « Retry » runs the supervision again (D937).
 */
export function IdentityAlert({
  error,
  onRetry
}: {
  error: string | undefined
  onRetry: () => void
}): ReactElement {
  const { t } = useI18n()
  return (
    <Alert
      severity="error"
      role="alert"
      data-testid="bots-identity-error"
      action={
        // Another browser holds its credentials: asking again changes nothing
        error === 'not_supervised_here' ? undefined : (
          <Button
            color="inherit"
            size="small"
            data-testid="bots-identity-retry"
            onClick={onRetry}
          >
            {t('common.retry')}
          </Button>
        )
      }
    >
      {t(
        error === 'not_supervised_here'
          ? 'bots.notSupervisedHere'
          : 'bots.identityFailed'
      )}
    </Alert>
  )
}
