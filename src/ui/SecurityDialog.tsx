import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type ReactElement } from 'react'

import {
  Alert,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  List,
  ListItem,
  ListItemText,
  Typography
} from '@linagora/twake-mui'

import { type Device } from '@/domain/encryption'
import { Stack } from '@/ds/Stack/Stack'

import { ConfirmDialog } from './ConfirmDialog'
import { useChatApp } from './chatAppContext'
import { formatAge } from './format'
import { useI18n } from './useI18n'

/** The devices of the user, their trust, and the reset of the identity. */
export function SecurityDialog({
  open,
  onClose
}: {
  open: boolean
  onClose: () => void
}): ReactElement {
  const { t, lang } = useI18n()
  const { app, accountKey } = useChatApp()
  const queryClient = useQueryClient()
  const [removing, setRemoving] = useState<Device | null>(null)
  const [isResetting, setIsResetting] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const [newKey, setNewKey] = useState<string | null>(null)
  const [isReset, setIsReset] = useState(false)

  const { data: devices = [] } = useQuery({
    queryKey: ['devices', accountKey],
    enabled: open,
    queryFn: () => app.fetchDevices()
  })
  const refresh = (): Promise<void> =>
    queryClient.invalidateQueries({
      predicate: query => query.queryKey[1] === accountKey
    })
  const remove = useMutation({
    mutationFn: (deviceId: string) => app.removeDevice(deviceId, 'pointer'),
    onSuccess: result => {
      if (result.ok) void refresh()
      else setProblem(t('devices.failed', { reason: result.error }))
    }
  })
  const reset = useMutation({
    mutationFn: () => app.resetIdentity('pointer'),
    onSuccess: result => {
      if (!result.ok) {
        setProblem(t('devices.failed', { reason: result.error }))
        return
      }
      setIsReset(true)
      if (!result.keySaved) setNewKey(result.recoveryKey)
      void refresh()
    }
  })

  const label = (device: Device): string => device.name ?? device.id
  // The dialog of the verification takes over once the request is sent
  const askVerification = async (deviceId: string | null): Promise<void> => {
    const result = await app.verification.request(deviceId, 'pointer')
    if (result.ok) onClose()
    else setProblem(t('devices.failed', { reason: result.error }))
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="medium"
      aria-labelledby="security-dialog-title"
    >
      <DialogTitle id="security-dialog-title">{t('devices.title')}</DialogTitle>
      <DialogContent>
        <Stack gap={2}>
          {problem ? (
            <Alert
              severity="error"
              role="alert"
              onClose={() => {
                setProblem(null)
              }}
            >
              {problem}
            </Alert>
          ) : null}
          <List data-testid="device-list">
            {devices.map(device => (
              <ListItem
                key={device.id}
                data-testid="device"
                gutters="disabled"
                secondaryAction={
                  device.isCurrent ? (
                    device.isVerified ? null : (
                      <Button
                        size="small"
                        onClick={() => {
                          void askVerification(null)
                        }}
                      >
                        {t('security.useOtherDevice')}
                      </Button>
                    )
                  ) : (
                    <Stack direction="row" gap={1}>
                      {device.isVerified || !device.hasEncryption ? null : (
                        <Button
                          size="small"
                          data-testid="device-verify"
                          onClick={() => {
                            void askVerification(device.id)
                          }}
                        >
                          {t('devices.verify')}
                        </Button>
                      )}
                      <Button
                        size="small"
                        color="error"
                        onClick={() => {
                          setRemoving(device)
                        }}
                      >
                        {t('devices.signOut')}
                      </Button>
                    </Stack>
                  )
                }
              >
                <ListItemText
                  primary={
                    <Stack direction="row" gap={1} align="center">
                      <span>{label(device)}</span>
                      {device.isCurrent ? (
                        <Chip size="small" label={t('devices.current')} />
                      ) : null}
                      <Chip
                        size="small"
                        color={device.isVerified ? 'success' : 'warning'}
                        variant="outlined"
                        label={
                          device.isVerified
                            ? t('devices.verified')
                            : device.hasEncryption
                              ? t('devices.unverified')
                              : t('devices.noEncryption')
                        }
                      />
                    </Stack>
                  }
                  secondary={
                    device.lastSeenAt
                      ? t('devices.lastSeen', {
                          when: formatAge(device.lastSeenAt, Date.now(), lang)
                        })
                      : device.id
                  }
                />
              </ListItem>
            ))}
          </List>
          <Stack gap={1}>
            <Typography variant="h6" component="h3">
              {t('devices.resetTitle')}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              {t('devices.resetExplain')}
            </Typography>
            {isReset ? (
              <Alert severity="success">
                {newKey
                  ? t('devices.resetKeepKey', { key: newKey })
                  : t('devices.resetDone')}
              </Alert>
            ) : (
              <Stack direction="row">
                <Button
                  color="error"
                  variant="outlined"
                  disabled={reset.isPending}
                  onClick={() => {
                    setIsResetting(true)
                  }}
                >
                  {t('devices.reset')}
                </Button>
              </Stack>
            )}
          </Stack>
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>{t('common.close')}</Button>
      </DialogActions>
      <ConfirmDialog
        open={removing !== null}
        title={t('devices.signOutTitle', {
          name: removing ? label(removing) : ''
        })}
        text={t('devices.signOutText')}
        confirmLabel={t('devices.signOut')}
        onClose={() => {
          setRemoving(null)
        }}
        onConfirm={() => {
          if (removing) remove.mutate(removing.id)
          setRemoving(null)
        }}
      />
      <ConfirmDialog
        open={isResetting}
        title={t('devices.resetConfirmTitle')}
        text={t('devices.resetConfirmText')}
        confirmLabel={t('devices.reset')}
        onClose={() => {
          setIsResetting(false)
        }}
        onConfirm={() => {
          setIsResetting(false)
          reset.mutate()
        }}
      />
    </Dialog>
  )
}
