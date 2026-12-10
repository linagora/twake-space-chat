import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState, type ReactElement } from 'react'

import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  TextField
} from '@linagora/twake-mui'

import { Stack } from '@/ds/Stack/Stack'

import { ClosableDialogTitle } from './ClosableDialogTitle'
import { useChatApp } from './chatAppContext'
import { describeError } from './describeError'
import { chatKeys, refreshAccount } from './queries'
import { useI18n } from './useI18n'

/**
 * What each refusal tells the user, with what to do next (#1571): a key that
 * opens nothing is often one from before a reset by another client.
 */
const ERROR_TEXT = {
  empty_key: 'security.invalid',
  invalid_key: 'security.invalidKey',
  backup_not_ready: 'security.backupNotReady',
  request_failed: 'security.failed'
} as const

export function VerifyDeviceDialog({
  open,
  onClose
}: {
  open: boolean
  onClose: () => void
}): ReactElement {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const queryClient = useQueryClient()
  const [key, setKey] = useState('')
  const [error, setError] = useState<string | null>(null)
  const verify = useMutation({
    mutationFn: () => app.encryption.verifyDevice(key, 'keyboard'),
    onMutate: () => {
      setError(null)
    },
    onSuccess: async result => {
      if (result.ok) {
        // The key is never kept
        setKey('')
        onClose()
        await queryClient.invalidateQueries({
          queryKey: chatKeys.security(accountKey)
        })
        await refreshAccount(queryClient, accountKey)
        return
      }
      setError(t(ERROR_TEXT[result.error]))
    }
  })
  const isBusy = verify.isPending
  const askOtherDevice = async (): Promise<void> => {
    setError(null)
    const result = await app.encryption.verification.request(null, 'pointer')
    // Stays open on a failure: the recovery key is the way left
    if (result.ok) onClose()
    else setError(describeError(t, result.error))
  }

  return (
    <Dialog
      data-testid="verify-device-dialog"
      open={open}
      onClose={onClose}
      size="small"
      aria-labelledby="verify-title"
    >
      <form
        onSubmit={event => {
          event.preventDefault()
          verify.mutate()
        }}
      >
        <ClosableDialogTitle id="verify-title" onClose={onClose}>
          {t('security.title')}
        </ClosableDialogTitle>
        <DialogContent>
          <Stack gap={2}>
            <DialogContentText>{t('security.explain')}</DialogContentText>
            <TextField
              fullWidth
              multiline
              size="small"
              label={t('security.key')}
              value={key}
              autoComplete="off"
              // A wrong key: the field says so and points to why (RGAA 11.10)
              error={Boolean(error)}
              slotProps={{
                htmlInput: {
                  'data-testid': 'recovery-key',
                  spellCheck: false,
                  autoCapitalize: 'none',
                  autoCorrect: 'off',
                  'aria-describedby': error ? 'verify-error' : undefined
                }
              }}
              onChange={event => {
                setKey(event.target.value)
              }}
            />
            {error ? (
              <Alert id="verify-error" severity="error" role="alert">
                {error}
              </Alert>
            ) : null}
          </Stack>
        </DialogContent>
        <DialogActions>
          {/* The other way, apart on the left */}
          <Button
            variant="text"
            data-testid="verify-with-device"
            onClick={() => {
              void askOtherDevice()
            }}
          >
            {t('security.useOtherDevice')}
          </Button>
          <Stack grow />
          <Button
            type="submit"
            variant="contained"
            disabled={isBusy || key.trim() === ''}
            data-testid="recovery-key-submit"
          >
            {t('security.submit')}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  )
}
