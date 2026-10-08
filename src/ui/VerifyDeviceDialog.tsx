import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState, type ReactElement } from 'react'

import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  TextField
} from '@linagora/twake-mui'

import { Stack } from '@/ds/Stack/Stack'

import { useChatApp } from './chatAppContext'
import { chatKeys, refreshAccount } from './queries'
import { useI18n } from './useI18n'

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
      setError(
        result.error === 'invalid_key' || result.error === 'empty_key'
          ? t('security.invalid')
          : t('security.failed')
      )
    }
  })
  const isBusy = verify.isPending

  return (
    <Dialog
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
        <DialogTitle id="verify-title">{t('security.title')}</DialogTitle>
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
          {/* The other way, apart on the left; cancel and verify together */}
          <Button
            variant="text"
            data-testid="verify-with-device"
            onClick={() => {
              onClose()
              void app.encryption.verification.request(null, 'pointer')
            }}
          >
            {t('security.useOtherDevice')}
          </Button>
          <Stack grow />
          <Button variant="text" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button
            type="submit"
            variant="contained"
            disabled={isBusy || key.trim() === ''}
          >
            {t('security.submit')}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  )
}
