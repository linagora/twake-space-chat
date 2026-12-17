import { useId, useState, type ReactElement } from 'react'

import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  Tab,
  Tabs
} from '@linagora/twake-mui'

import { type BotAccount, type BotCredentials } from '@/domain/botAccount'
import { CodeBlock } from '@/ds/CodeBlock/CodeBlock'
import { Stack } from '@/ds/Stack/Stack'

import { ClosableDialogTitle } from './ClosableDialogTitle'
import { useChatApp } from './chatAppContext'
import { showToast } from './toasts'
import { useI18n } from './useI18n'

type Form = 'environment' | 'token'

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

/**
 * Shows the token of an agent once, as the lines of a `.env` file or as the
 * token alone, with one « Copy » button for the tab on screen.
 *
 * The token lives only in the props of this dialog: closing it (the button,
 * the cross or Escape) drops it, and nothing brings it back but « New token ».
 *
 * Used by: BotsSetting.
 */
export function BotTokenDialog({
  bot,
  credentials,
  homeserverUrl,
  onClose
}: {
  bot: BotAccount
  credentials: BotCredentials
  homeserverUrl: string
  onClose: () => void
}): ReactElement {
  const { t } = useI18n()
  const { app } = useChatApp()
  const titleId = useId()
  const [form, setForm] = useState<Form>('environment')
  const text =
    form === 'token'
      ? credentials.accessToken
      : environmentOf(homeserverUrl, bot.userId, credentials.accessToken)
  const copy = (): void => {
    void (async () => {
      try {
        await navigator.clipboard.writeText(text)
      } catch {
        showToast({ message: t('chat.copyRefused'), isError: true })
        return
      }
      app.tracking.trackUiAction({
        name: 'bot_token_copied',
        what: form,
        input: 'pointer'
      })
    })()
  }

  return (
    <Dialog
      open
      size="small"
      aria-labelledby={titleId}
      data-testid="bot-token-dialog"
      onClose={onClose}
    >
      <ClosableDialogTitle id={titleId} focusesTitle onClose={onClose}>
        {t('bots.connectTitle', { name: bot.name })}
      </ClosableDialogTitle>
      <DialogContent>
        <Stack gap={2}>
          <Tabs
            value={form}
            onChange={(_event, next: Form) => {
              setForm(next)
            }}
          >
            <Tab
              value="environment"
              data-testid="bot-tab-environment"
              label={t('bots.tabEnvironment')}
            />
            <Tab
              value="token"
              data-testid="bot-tab-token"
              label={t('bots.tabToken')}
            />
          </Tabs>
          <CodeBlock data-testid="bot-token">{text}</CodeBlock>
          <Stack direction="row">
            <Button variant="outlined" data-testid="bot-copy" onClick={copy}>
              {t('bots.copy')}
            </Button>
          </Stack>
          <Alert severity="warning">{t('bots.tokenOnce')}</Alert>
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button
          variant="contained"
          data-testid="bot-token-done"
          onClick={onClose}
        >
          {t('bots.copiedIt')}
        </Button>
      </DialogActions>
    </Dialog>
  )
}
