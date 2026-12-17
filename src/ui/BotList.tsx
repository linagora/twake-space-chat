import { type ReactElement } from 'react'

import {
  Alert,
  Button,
  CircularProgress,
  Typography
} from '@linagora/twake-mui'

import { type BotAccount } from '@/domain/botAccount'
import { expected } from '@/domain/expected'
import { Stack } from '@/ds/Stack/Stack'

import { SuspendedNote } from './BotAlerts'
import type { useBotList } from './useBots'
import { useI18n } from './useI18n'

/**
 * The loading, the failure with « Retry », the empty list, or the bots.
 *
 * Used by: BotsSetting.
 */
export function BotList({
  state,
  onSignIn,
  isIssuing,
  onIssue,
  onSuspend,
  onRename,
  onDelete
}: {
  state: ReturnType<typeof useBotList>
  /** « Sign in »: the Twake SSO has no session for the bots. */
  onSignIn: () => Promise<void>
  isIssuing: boolean
  onIssue: (bot: BotAccount) => void
  onSuspend: (bot: BotAccount) => void
  onRename: (bot: BotAccount) => void
  onDelete: (bot: BotAccount) => void
}): ReactElement {
  const { t } = useI18n()
  if (!state.data?.ok) {
    return state.isPending ? (
      <Alert
        severity="info"
        role="status"
        icon={<CircularProgress size={20} color="inherit" aria-hidden />}
      >
        {t('bots.loading')}
      </Alert>
    ) : state.data?.error === 'signin_required' ? (
      <Alert
        severity="warning"
        role="alert"
        data-testid="bots-signin"
        action={
          <Button
            color="inherit"
            size="small"
            data-testid="bots-signin-button"
            onClick={() => {
              // A closed popup leaves the message and its button as they are
              void onSignIn()
                .then(() => state.refetch())
                .catch(expected('the popup was closed: nothing to read again'))
            }}
          >
            {t('bots.signIn')}
          </Button>
        }
      >
        {t('bots.signInRequired')}
      </Alert>
    ) : (
      <Alert
        severity="error"
        role="alert"
        data-testid="bots-load-error"
        action={
          <Button
            color="inherit"
            size="small"
            data-testid="bots-retry"
            onClick={() => {
              void state.refetch()
            }}
          >
            {t('common.retry')}
          </Button>
        }
      >
        {t('bots.loadFailed')}
      </Alert>
    )
  }
  if (state.data.bots.length === 0) {
    return <Typography>{t('bots.empty')}</Typography>
  }
  return (
    <Stack component="ul" gap={1.5} data-testid="bots-list">
      {state.data.bots.map(bot => (
        <Stack component="li" key={bot.userId} gap={1} data-testid="bot-row">
          <Stack>
            <Typography variant="body2">{bot.name}</Typography>
            <Typography variant="caption" color="text.secondary">
              {bot.userId}
            </Typography>
            <SuspendedNote bot={bot} />
          </Stack>
          <Stack direction="row" gap={1} wrap>
            <Button
              size="small"
              variant="outlined"
              data-testid="bot-issue"
              disabled={isIssuing}
              onClick={() => {
                onIssue(bot)
              }}
            >
              {t('bots.giveToken')}
            </Button>
            <Button
              size="small"
              data-testid="bot-suspend"
              onClick={() => {
                onSuspend(bot)
              }}
            >
              {t('bots.suspend')}
            </Button>
            <Button
              size="small"
              data-testid="bot-rename"
              onClick={() => {
                onRename(bot)
              }}
            >
              {t('bots.rename')}
            </Button>
            <Button
              size="small"
              color="error"
              data-testid="bot-delete"
              onClick={() => {
                onDelete(bot)
              }}
            >
              {t('bots.delete')}
            </Button>
          </Stack>
        </Stack>
      ))}
    </Stack>
  )
}
