import { type ReactElement } from 'react'

import { Box, Button, Typography } from '@linagora/twake-mui'

import { type BotAccount, type BotCredentials } from '@/domain/botAccount'
import { CodeBlock } from '@/ds/CodeBlock/CodeBlock'
import { Stack } from '@/ds/Stack/Stack'

import { useChatApp } from './chatAppContext'
import { showToast } from './toasts'
import { useI18n } from './useI18n'

function environmentOf(
  homeserverUrl: string,
  userId: string,
  accessToken: string
): string {
  return [
    `MATRIX_HOMESERVER=${homeserverUrl}`,
    `MATRIX_USER_ID=${userId}`,
    `MATRIX_ACCESS_TOKEN=${accessToken}`
  ].join('\n')
}

export function BotTokenPanel({
  bot,
  credentials,
  homeserverUrl,
  isBusy,
  onRegenerate,
  onDone
}: {
  bot: BotAccount
  credentials: BotCredentials
  homeserverUrl: string
  isBusy: boolean
  onRegenerate: () => void
  onDone: () => void
}): ReactElement {
  const { t } = useI18n()
  const { app } = useChatApp()
  const environment = environmentOf(
    homeserverUrl,
    bot.userId,
    credentials.accessToken
  )
  const copy = (what: 'token' | 'environment'): void => {
    const text = what === 'token' ? credentials.accessToken : environment
    void (async () => {
      try {
        await navigator.clipboard.writeText(text)
      } catch {
        showToast({ message: t('chat.copyRefused'), isError: true })
        return
      }
      app.tracking.trackUiAction({
        name: 'bot_token_copied',
        what,
        input: 'pointer'
      })
    })()
  }

  return (
    <Box
      component="section"
      aria-label={t('bots.tokenTitle')}
      data-testid="bot-token-panel"
    >
      <Stack gap={1}>
        <Typography variant="subtitle2">
          {t('bots.tokenFor', { name: bot.name })}
        </Typography>
        <Typography variant="body2">{t('bots.tokenOnce')}</Typography>
        <CodeBlock data-testid="bot-token">{credentials.accessToken}</CodeBlock>
        <CodeBlock>{environment}</CodeBlock>
        <Stack direction="row" gap={1} wrap>
          <Button
            variant="outlined"
            data-testid="bot-copy-token"
            onClick={() => {
              copy('token')
            }}
          >
            {t('bots.copyToken')}
          </Button>
          <Button
            variant="outlined"
            data-testid="bot-copy-environment"
            onClick={() => {
              copy('environment')
            }}
          >
            {t('bots.copyEnvironment')}
          </Button>
          <Button
            variant="outlined"
            data-testid="bot-regenerate"
            disabled={isBusy}
            onClick={onRegenerate}
          >
            {t('bots.regenerate')}
          </Button>
          <Button
            variant="contained"
            data-testid="bot-token-done"
            onClick={onDone}
          >
            {t('bots.done')}
          </Button>
        </Stack>
      </Stack>
    </Box>
  )
}
