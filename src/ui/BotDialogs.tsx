import { useId, useState, type ReactElement, type ReactNode } from 'react'

import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  TextField,
  Typography
} from '@linagora/twake-mui'

import { MAX_ACCOUNTS } from '@/app/sessionAccounts'
import {
  BOT_QUOTA,
  botSlugOf,
  isValidBotName,
  type BotAccount,
  type BotError,
  type BotOutcome
} from '@/domain/botAccount'
import { Stack } from '@/ds/Stack/Stack'

import { ClosableDialogTitle } from './ClosableDialogTitle'
import { botErrorKey } from './botErrorKey'
import { useChatApp } from './chatAppContext'
import { useI18n } from './useI18n'

/**
 * What the three dialogs share: the title with its X, the content, and a
 * footer with « Cancel » and the action. `data-testid` names the dialog on
 * its root (`dialog_left` reads it): static, never a name or an id.
 */
function BotDialog({
  'data-testid': testId,
  title,
  actionLabel,
  isActionDisabled,
  isBusy,
  color = 'primary',
  error,
  onSubmit,
  onClose,
  children
}: {
  'data-testid': string
  title: string
  actionLabel: string
  isActionDisabled: boolean
  isBusy: boolean
  color?: 'primary' | 'error'
  error: BotError | null
  onSubmit: () => void
  onClose: () => void
  children: ReactNode
}): ReactElement {
  const { t } = useI18n()
  const titleId = useId()
  return (
    <Dialog
      open
      size="small"
      aria-labelledby={titleId}
      data-testid={testId}
      onClose={onClose}
    >
      <ClosableDialogTitle id={titleId} focusesTitle onClose={onClose}>
        {title}
      </ClosableDialogTitle>
      <DialogContent>
        <Stack gap={2}>
          {children}
          {error ? (
            <Alert severity="error" role="alert">
              {t(botErrorKey(error), {
                max: error === 'no_account_slot' ? MAX_ACCOUNTS : BOT_QUOTA
              })}
            </Alert>
          ) : null}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button data-testid="bot-dialog-cancel" onClick={onClose}>
          {t('common.cancel')}
        </Button>
        <Button
          variant="contained"
          color={color}
          data-testid="bot-dialog-confirm"
          disabled={isActionDisabled || isBusy}
          onClick={onSubmit}
        >
          {actionLabel}
        </Button>
      </DialogActions>
    </Dialog>
  )
}

/** The state of an action of a dialog: running, and why it failed. */
function useAction(): {
  error: BotError | null
  isBusy: boolean
  clearError: () => void
  run: (call: () => Promise<BotOutcome>, onOk: () => void) => void
} {
  const [error, setError] = useState<BotError | null>(null)
  const [isBusy, setBusy] = useState(false)
  const run = (call: () => Promise<BotOutcome>, onOk: () => void): void => {
    setBusy(true)
    setError(null)
    void (async () => {
      const outcome = await call()
      if (outcome.ok) {
        onOk()
      } else {
        setBusy(false)
        setError(outcome.error)
      }
    })()
  }
  return {
    error,
    isBusy,
    clearError: () => {
      setError(null)
    },
    run
  }
}

/**
 * « Create a bot »: the name alone. The owner never types the identifier: it
 * comes from the name, and is shown read only (D946; the side service may add
 * -2, -3… if it is taken). The dialog closes through `onCreate`, which keeps
 * what the creation answered.
 */
export function CreateBotDialog({
  onCreate,
  onClose
}: {
  onCreate: (input: { name: string }) => Promise<BotOutcome>
  onClose: () => void
}): ReactElement {
  const { t } = useI18n()
  const { userId } = useChatApp()
  const [name, setName] = useState('')
  const action = useAction()
  // `@bot.<owner localpart>.<slug>:<server>`, as the side service builds it
  const [localpart = '', server = ''] = userId.slice(1).split(':')
  return (
    <BotDialog
      data-testid="bot-create-dialog"
      title={t('bots.create')}
      actionLabel={t('bots.createAction')}
      isActionDisabled={!isValidBotName(name)}
      isBusy={action.isBusy}
      error={action.error}
      onSubmit={() => {
        action.run(() => onCreate({ name }), onClose)
      }}
      onClose={onClose}
    >
      <DialogContentText>{t('bots.createHelp')}</DialogContentText>
      <TextField
        fullWidth
        margin="normal"
        label={t('bots.name')}
        value={name}
        slotProps={{ htmlInput: { 'data-testid': 'bot-name' } }}
        onChange={event => {
          setName(event.target.value)
          action.clearError()
        }}
      />
      <Stack>
        <Typography variant="caption" color="text.secondary">
          {t('bots.idLabel')}
        </Typography>
        <Typography variant="body2" data-testid="bot-id-preview">
          {`@bot.${localpart}.${botSlugOf(name)}:${server}`}
        </Typography>
      </Stack>
    </BotDialog>
  )
}

/** « Rename the bot »: starts on its name. */
export function RenameBotDialog({
  bot,
  onRename,
  onClose
}: {
  bot: BotAccount
  onRename: (name: string) => Promise<BotOutcome>
  onClose: () => void
}): ReactElement {
  const { t } = useI18n()
  const [name, setName] = useState(bot.name)
  const action = useAction()
  return (
    <BotDialog
      data-testid="bot-rename-dialog"
      title={t('bots.renameTitle')}
      actionLabel={t('bots.save')}
      isActionDisabled={!isValidBotName(name)}
      isBusy={action.isBusy}
      error={action.error}
      onSubmit={() => {
        action.run(() => onRename(name), onClose)
      }}
      onClose={onClose}
    >
      <TextField
        fullWidth
        margin="normal"
        label={t('bots.name')}
        value={name}
        slotProps={{ htmlInput: { 'data-testid': 'bot-name' } }}
        onChange={event => {
          setName(event.target.value)
          action.clearError()
        }}
      />
    </BotDialog>
  )
}

/** « Delete this bot? »: what is lost, then the confirmation. */
export function DeleteBotDialog({
  bot,
  onDelete,
  onClose
}: {
  bot: BotAccount
  onDelete: () => Promise<BotOutcome>
  onClose: () => void
}): ReactElement {
  const { t } = useI18n()
  const action = useAction()
  return (
    <BotDialog
      data-testid="bot-delete-dialog"
      title={t('bots.deleteTitle')}
      actionLabel={t('bots.delete')}
      color="error"
      isActionDisabled={false}
      isBusy={action.isBusy}
      error={action.error}
      onSubmit={() => {
        action.run(onDelete, onClose)
      }}
      onClose={onClose}
    >
      <DialogContentText>
        {t('bots.deleteText', { name: bot.name })}
      </DialogContentText>
    </BotDialog>
  )
}
