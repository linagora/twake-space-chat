import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useId, useState, type ReactElement } from 'react'

import { Check, Copy, Icon, Pen } from '@linagora/twake-icons'
import {
  Alert,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  List,
  ListItem,
  ListItemText,
  Switch,
  TextField,
  Typography
} from '@linagora/twake-mui'

import { reserveSsoFallbackWindow } from '@/app/ssoFallbackWindow'
import { type Device } from '@/domain/encryption'
import { IconAction } from '@/ds/IconAction/IconAction'
import { LiveStatus } from '@/ds/LiveStatus/LiveStatus'
import { Stack } from '@/ds/Stack/Stack'

import { ConfirmDialog } from './ConfirmDialog'
import { useChatApp } from './chatAppContext'
import { describeError } from './describeError'
import { formatAge } from './format'
import { chatKeys, ignoredUsersQuery, refreshAccount } from './queries'
import { useCopy } from './useCopy'
import { useI18n } from './useI18n'

/** The devices of the user, their trust, and the reset of the identity. */
export function SecuritySettings(): ReactElement {
  const { t, lang } = useI18n()
  const { app, accountKey } = useChatApp()
  const queryClient = useQueryClient()
  // One device, or all the others at once (as the Flutter client offers)
  const [removing, setRemoving] = useState<{
    ids: string[]
    title: string
  } | null>(null)
  const [renaming, setRenaming] = useState<Device | null>(null)
  // The device to block, or to unblock (`isBlocked`: it is blocked now)
  const [blocking, setBlocking] = useState<Device | null>(null)
  const [isResetting, setIsResetting] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const [newKey, setNewKey] = useState<string | null>(null)
  const [isReset, setIsReset] = useState(false)

  const { data: devices = [] } = useQuery({
    queryKey: ['devices', accountKey],
    queryFn: () => app.encryption.fetchDevices()
  })
  const receiptsKey = ['privateReceipts', accountKey]
  const { data: isPrivate = false } = useQuery({
    queryKey: receiptsKey,
    queryFn: () => app.notifications.fetchPrivateReceipts()
  })
  const saveReceipts = useMutation({
    mutationFn: (value: boolean) =>
      app.notifications.savePrivateReceipts(value, 'pointer'),
    onSuccess: result => {
      if (result.ok)
        void queryClient.invalidateQueries({ queryKey: receiptsKey })
      else
        setProblem(
          t('settings.failed', { reason: describeError(t, result.error) })
        )
    }
  })
  const refresh = (): Promise<void> => refreshAccount(queryClient, accountKey)
  const remove = useMutation({
    mutationFn: (deviceIds: string[]) =>
      app.encryption.removeDevice(deviceIds, 'pointer'),
    onSuccess: result => {
      if (result.ok) void refresh()
      else
        setProblem(
          t('devices.failed', { reason: describeError(t, result.error) })
        )
    }
  })
  const rename = useMutation({
    mutationFn: ({ id, name }: { id: string; name: string }) =>
      app.encryption.renameDevice(id, name, 'pointer'),
    onSuccess: result => {
      if (result.ok) void refresh()
      else
        setProblem(
          t('devices.failed', { reason: describeError(t, result.error) })
        )
    }
  })
  const block = useMutation({
    mutationFn: ({ id, isBlocked }: { id: string; isBlocked: boolean }) =>
      app.encryption.blockDevice(id, isBlocked, 'pointer'),
    onSuccess: result => {
      if (result.ok) void refresh()
      else
        setProblem(
          t('devices.failed', { reason: describeError(t, result.error) })
        )
    }
  })
  const others = devices.filter(device => !device.isCurrent)
  const reset = useMutation({
    mutationFn: () => app.encryption.resetIdentity('pointer'),
    onSuccess: result => {
      if (!result.ok) {
        setProblem(
          t('devices.failed', { reason: describeError(t, result.error) })
        )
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
    const result = await app.encryption.verification.request(
      deviceId,
      'pointer'
    )
    if (!result.ok)
      setProblem(
        t('devices.failed', { reason: describeError(t, result.error) })
      )
  }

  return (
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
      <FormControlLabel
        control={
          <Switch
            checked={isPrivate}
            disabled={saveReceipts.isPending}
            slotProps={{
              input: { 'data-testid': 'toggle-private-receipts' } as object
            }}
            onChange={(_event, checked) => {
              saveReceipts.mutate(checked)
            }}
          />
        }
        label={t('settings.privateReceipts')}
      />
      <Typography variant="body2" color="text.secondary">
        {t('settings.privateReceiptsHelp')}
      </Typography>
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
                  {device.hasEncryption ? (
                    <Button
                      size="small"
                      data-testid="device-block"
                      onClick={() => {
                        setBlocking(device)
                      }}
                    >
                      {device.isBlocked
                        ? t('devices.unblock')
                        : t('devices.block')}
                    </Button>
                  ) : null}
                  <Button
                    size="small"
                    color="error"
                    onClick={() => {
                      setRemoving({
                        ids: [device.id],
                        title: t('devices.signOutTitle', {
                          name: label(device)
                        })
                      })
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
                  <IconAction
                    size="small"
                    label={t('devices.rename', { name: label(device) })}
                    data-testid="device-rename"
                    onClick={() => {
                      setRenaming(device)
                    }}
                  >
                    <Icon icon={Pen} />
                  </IconAction>
                  {device.isCurrent ? (
                    <Chip size="small" label={t('devices.current')} />
                  ) : null}
                  {device.isBlocked ? (
                    <Chip
                      size="small"
                      color="error"
                      variant="outlined"
                      label={t('devices.blocked')}
                    />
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
                  : // Never the id twice: the first line shows it without a name
                    label(device) === device.id
                    ? undefined
                    : device.id
              }
            />
          </ListItem>
        ))}
      </List>
      {others.length > 1 ? (
        <Stack direction="row">
          <Button
            color="error"
            data-testid="devices-sign-out-others"
            onClick={() => {
              setRemoving({
                ids: others.map(device => device.id),
                title: t('devices.signOutOthersTitle', {
                  smart_count: others.length
                })
              })
            }}
          >
            {t('devices.signOutOthers')}
          </Button>
        </Stack>
      ) : null}
      <OwnDeviceKey />
      <IgnoredPeople onProblem={setProblem} />
      <RecoveryKeyRow onProblem={setProblem} />
      <Stack gap={1}>
        <Typography variant="h6" component="h2">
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
              data-testid="identity-reset"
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
      <ConfirmDialog
        open={removing !== null}
        title={removing?.title ?? ''}
        text={t('devices.signOutText')}
        confirmLabel={t('devices.signOut')}
        onClose={() => {
          setRemoving(null)
        }}
        onConfirm={() => {
          if (removing) {
            // The server asks who the user is: its popup opens from the click
            const release = reserveSsoFallbackWindow()
            remove.mutate(removing.ids, { onSettled: release })
          }
          setRemoving(null)
        }}
      />
      <ConfirmDialog
        open={blocking !== null}
        title={t(
          blocking?.isBlocked ? 'devices.unblockTitle' : 'devices.blockTitle',
          {
            name: blocking ? label(blocking) : ''
          }
        )}
        text={t(
          blocking?.isBlocked ? 'devices.unblockText' : 'devices.blockText'
        )}
        confirmLabel={
          blocking?.isBlocked ? t('devices.unblock') : t('devices.block')
        }
        onClose={() => {
          setBlocking(null)
        }}
        onConfirm={() => {
          if (blocking)
            block.mutate({ id: blocking.id, isBlocked: !blocking.isBlocked })
          setBlocking(null)
        }}
      />
      {renaming ? (
        <RenameDialog
          device={renaming}
          onClose={() => {
            setRenaming(null)
          }}
          onRename={name => {
            rename.mutate({ id: renaming.id, name })
            setRenaming(null)
          }}
        />
      ) : null}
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
          const release = reserveSsoFallbackWindow()
          reset.mutate(undefined, { onSettled: release })
        }}
      />
    </Stack>
  )
}

/**
 * The recovery key ToM keeps (D14), as in the Flutter client: masked, copied
 * after a warning. Only whether there is one is kept in memory; the key
 * itself is fetched again for the copy and dropped at once.
 */
function RecoveryKeyRow({
  onProblem
}: {
  onProblem: (problem: string) => void
}): ReactElement | null {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const fetchRecoveryKey = app.encryption.fetchRecoveryKey
  const [isWarning, setIsWarning] = useState(false)
  const { isCopied, copy: copyText } = useCopy()
  // eslint-disable-next-line @tanstack/query/exhaustive-deps -- fetchRecoveryKey comes from app, which accountKey already names
  const { data: hasKey = false } = useQuery({
    queryKey: ['recovery-key-kept', accountKey],
    queryFn: async () =>
      fetchRecoveryKey ? (await fetchRecoveryKey()) !== null : false,
    enabled: fetchRecoveryKey !== null
  })
  if (!fetchRecoveryKey || !hasKey) return null

  const copy = async (): Promise<void> => {
    try {
      const key = await fetchRecoveryKey()
      if (key !== null && (await copyText(key))) {
        app.tracking.trackUiAction({
          name: 'recovery_key_copied',
          input: 'pointer'
        })
        return
      }
    } catch {
      // Told below
    }
    onProblem(t('recoveryKey.failed'))
  }

  return (
    <Stack gap={1} data-testid="recovery-key">
      <Typography variant="h6" component="h2">
        {t('recoveryKey.title')}
      </Typography>
      <Typography variant="body2" color="text.secondary">
        {t('recoveryKey.explain')}
      </Typography>
      <Stack direction="row" gap={2} align="center">
        <Typography aria-hidden="true">{'\u2022'.repeat(32)}</Typography>
        <Button
          size="small"
          data-testid="recovery-key-copy"
          onClick={() => {
            setIsWarning(true)
          }}
        >
          {t('recoveryKey.copy')}
        </Button>
      </Stack>
      <Typography role="status" variant="body2">
        {isCopied ? t('recoveryKey.copied') : null}
      </Typography>
      <ConfirmDialog
        open={isWarning}
        title={t('recoveryKey.title')}
        text={t('recoveryKey.warning')}
        confirmLabel={t('recoveryKey.copy')}
        onClose={() => {
          setIsWarning(false)
        }}
        onConfirm={() => {
          setIsWarning(false)
          void copy()
        }}
      />
    </Stack>
  )
}

/** The name of a device, seen by the user only, as Flutter lets them set. */
function RenameDialog({
  device,
  onClose,
  onRename
}: {
  device: Device
  onClose: () => void
  onRename: (name: string) => void
}): ReactElement {
  const { t } = useI18n()
  const [name, setName] = useState(device.name ?? '')
  const titleId = useId()
  const isEmpty = name.trim() === ''
  return (
    <Dialog open onClose={onClose} size="small" aria-labelledby={titleId}>
      <form
        onSubmit={event => {
          event.preventDefault()
          if (!isEmpty) onRename(name)
        }}
      >
        <DialogTitle id={titleId}>{t('devices.renameTitle')}</DialogTitle>
        <DialogContent>
          <TextField
            fullWidth
            label={t('devices.name')}
            value={name}
            slotProps={{
              htmlInput: { maxLength: 100, 'data-testid': 'device-name' }
            }}
            onChange={event => {
              setName(event.target.value)
            }}
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={onClose}>{t('common.cancel')}</Button>
          <Button
            type="submit"
            disabled={isEmpty}
            data-testid="device-name-save"
          >
            {t('devices.renameSave')}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  )
}

/** The people whose messages the user hides, as Flutter lists them. */
function IgnoredPeople({
  onProblem
}: {
  onProblem: (problem: string) => void
}): ReactElement {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const queryClient = useQueryClient()
  const { data: ignored = [] } = useQuery(ignoredUsersQuery(app, accountKey))
  const unignore = useMutation({
    mutationFn: (userId: string) =>
      app.members.ignorePerson(userId, false, 'pointer'),
    onSuccess: result => {
      if (result.ok)
        void queryClient.invalidateQueries({
          queryKey: chatKeys.ignoredUsers(accountKey)
        })
      else
        onProblem(
          t('devices.failed', { reason: describeError(t, result.error) })
        )
    }
  })
  return (
    <Stack gap={1}>
      <Typography variant="h6" component="h2">
        {t('ignored.title')}
      </Typography>
      {ignored.length === 0 ? (
        <Typography variant="body2" color="text.secondary">
          {t('ignored.none')}
        </Typography>
      ) : (
        <List data-testid="ignored-list">
          {ignored.map(userId => (
            <ListItem
              key={userId}
              data-testid="ignored-person"
              gutters="disabled"
              secondaryAction={
                <Button
                  size="small"
                  disabled={unignore.isPending}
                  onClick={() => {
                    unignore.mutate(userId)
                  }}
                >
                  {t('profile.unignore')}
                </Button>
              }
            >
              <ListItemText primary={userId} />
            </ListItem>
          ))}
        </List>
      )}
    </Stack>
  )
}

/**
 * The public key of this device, as Flutter shows it, in groups of four
 * (as Element does) to compare it by eye with another client.
 */
function OwnDeviceKey(): ReactElement | null {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  // Refused clipboard: the key is on the screen to copy by hand
  const { isCopied, copy } = useCopy()
  const { data: key = null } = useQuery({
    queryKey: ['own-device-key', accountKey],
    queryFn: () => app.encryption.fetchOwnDeviceKey(),
    staleTime: Infinity
  })
  if (!key) return null
  return (
    <Stack gap={1}>
      <Typography variant="h6" component="h2">
        {t('devices.publicKey')}
      </Typography>
      <Stack direction="row" gap={1} align="center">
        <Typography
          variant="body2"
          component="code"
          data-testid="own-device-key"
        >
          {key.match(/.{1,4}/g)?.join(' ')}
        </Typography>
        <IconAction
          size="small"
          label={isCopied ? t('info.copied') : t('devices.copyPublicKey')}
          onClick={() => {
            void copy(key)
          }}
        >
          <Icon icon={isCopied ? Check : Copy} />
        </IconAction>
      </Stack>
      <LiveStatus text={isCopied ? t('info.copied') : ''} />
    </Stack>
  )
}
