import { type ReactElement } from 'react'

import { Alert, Button, Typography } from '@linagora/twake-mui'

import { BOT_QUOTA, type BotAccount, isBotSuspended } from '@/domain/botAccount'

import { botErrorKey } from './botErrorKey'
import { type BotNotice } from './useBotActions'
import { useI18n } from './useI18n'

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

export function SuspendedNote({
  bot
}: {
  bot: BotAccount
}): ReactElement | null {
  const { t } = useI18n()
  if (!isBotSuspended(bot)) return null
  return (
    <>
      <Typography variant="caption" color="error" data-testid="bot-suspended">
        {t('bots.suspendedLabel')}
      </Typography>
      {bot.suspendedReason ? (
        <Typography variant="caption" color="text.secondary">
          {t(`bots.suspendedReason.${bot.suspendedReason}`)}
        </Typography>
      ) : null}
    </>
  )
}
