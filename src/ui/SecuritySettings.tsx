import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useId, useState, type ReactElement } from 'react'

import { Check, Copy, Icon } from '@linagora/twake-icons'
import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  FormControlLabel,
  List,
  ListItem,
  ListItemText,
  Switch,
  TextField,
  Typography
} from '@linagora/twake-mui'

import { withSsoFallbackWindow } from '@/app/ssoFallbackWindow'
import { isNotificationService, type Device } from '@/domain/encryption'
import { useDense } from '@/ds/Density/Density'
import { IconAction } from '@/ds/IconAction/IconAction'
import { LiveStatus } from '@/ds/LiveStatus/LiveStatus'
import {
  SettingHelper,
  SettingsSection,
  useSettingsGap
} from '@/ds/SettingsSection/SettingsSection'
import { Stack } from '@/ds/Stack/Stack'

import { ClosableDialogTitle } from './ClosableDialogTitle'
import { ConfirmDialog } from './ConfirmDialog'
import { DeviceRow } from './DeviceRow'
import { NotificationServices } from './NotificationServices'
import { PersonAvatar } from './PersonAvatar'
import { VerifyDeviceDialog } from './VerifyDeviceDialog'
import { useChatApp } from './chatAppContext'
import { describeError } from './describeError'
import {
  chatKeys,
  deviceSecurityQuery,
  ignoredUsersQuery,
  personQuery,
  refreshAccount
} from './queries'
import { useCopy } from './useCopy'
import { useI18n } from './useI18n'

/** The devices of the user, their trust, and the reset of the identity. */
export function SecuritySettings(): ReactElement {
  const { t } = useI18n()
  const size = useDense() ? 'small' : 'medium'
  // The same space above the line of a section as under it
  const gap = useSettingsGap()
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
  const [isVerifying, setIsVerifying] = useState(false)
  const { data: security } = useQuery(deviceSecurityQuery(app, accountKey))
  // The same rule as the banner, which can be closed: this is the way back
  const canVerify =
    security !== undefined &&
    !security.isDeviceVerified &&
    (security.hasKeyBackup || security.hasSecretStorage)

  const { data: devices = [] } = useQuery({
    queryKey: chatKeys.devices(accountKey),
    queryFn: () => app.encryption.fetchDevices()
  })
  const receiptsKey = chatKeys.privateReceipts(accountKey)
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
      withSsoFallbackWindow(() =>
        app.encryption.removeDevice(deviceIds, 'pointer')
      ),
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
  // The notification services leave the list: no verification can reach them
  const listed = devices.filter(device => !isNotificationService(device))
  // « Sign out all others » spares them: it could cut the notifications of
  // the phone (they stay removable one by one, in their group)
  const others = listed.filter(device => !device.isCurrent)
  const reset = useMutation({
    mutationFn: () =>
      withSsoFallbackWindow(() => app.encryption.resetIdentity('pointer')),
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

  const label = (device: Device): string => device.name ?? t('devices.unnamed')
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

  const deviceActions = {
    onRename: setRenaming,
    onVerify: (deviceId: string | null) => void askVerification(deviceId),
    onBlock: setBlocking,
    onSignOut: (device: Device) => {
      setRemoving({
        ids: [device.id],
        title: t('devices.signOutTitle', { name: label(device) })
      })
    }
  }

  return (
    <Stack gap={gap}>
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
            size={size}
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
      <SettingHelper>{t('settings.privateReceiptsHelp')}</SettingHelper>
      <SettingHelper>{t('devices.help')}</SettingHelper>
      {/* The button acts on the devices: it sits right under them */}
      {canVerify ? (
        <Stack direction="row">
          <Button
            data-testid="settings-verify-device"
            onClick={() => {
              setIsVerifying(true)
            }}
          >
            {t('security.verify')}
          </Button>
          <VerifyDeviceDialog
            open={isVerifying}
            onClose={() => {
              setIsVerifying(false)
            }}
          />
        </Stack>
      ) : null}
      <Stack>
        <List disablePadding data-testid="device-list">
          {listed.map(device => (
            <DeviceRow key={device.id} device={device} {...deviceActions} />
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
        <NotificationServices
          devices={devices.filter(isNotificationService)}
          {...deviceActions}
        />
      </Stack>
      <OwnDeviceKey />
      <IgnoredPeople onProblem={setProblem} />
      <RecoveryKeyRow onProblem={setProblem} />
      <SettingsSection title={t('devices.resetTitle')}>
        <SettingHelper>{t('devices.resetExplain')}</SettingHelper>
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
              variant="text"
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
      </SettingsSection>
      <ConfirmDialog
        data-testid="sign-out-device-confirm"
        open={removing !== null}
        title={removing?.title ?? ''}
        text={t('devices.signOutText')}
        confirmLabel={t('devices.signOut')}
        onClose={() => {
          setRemoving(null)
        }}
        onConfirm={() => {
          if (removing) {
            remove.mutate(removing.ids)
          }
          setRemoving(null)
        }}
      />
      <ConfirmDialog
        data-testid={
          blocking?.isBlocked
            ? 'unblock-device-confirm'
            : 'block-device-confirm'
        }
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
        data-testid="reset-encryption-confirm"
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
    </Stack>
  )
}

/**
 * The recovery key ToM keeps (D14), as in the Flutter client: masked, copied
 * after a warning. Only whether there is one is kept in memory; the key
 * itself is fetched again for the copy and dropped at once. A key that no
 * longer opens the secret storage is not offered: the row says so (#1571);
 * while the check runs, or when it cannot tell, the copy stays.
 * Used by: SecuritySettings.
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
    queryKey: chatKeys.recoveryKeyKept(accountKey),
    queryFn: async () =>
      fetchRecoveryKey ? (await fetchRecoveryKey()) !== null : false,
    enabled: fetchRecoveryKey !== null
  })
  // Whether that key still opens the secret storage (#1571): a reset by
  // another client leaves ToM a key that opens nothing. Under the key above,
  // so that it follows the sync too and a reset elsewhere shows up
  const checkKeptKey = app.encryption.checkKeptKey
  // eslint-disable-next-line @tanstack/query/exhaustive-deps -- checkKeptKey comes from app, which accountKey already names
  const { data: match } = useQuery({
    queryKey: [...chatKeys.recoveryKeyKept(accountKey), 'match'],
    queryFn: () => (checkKeptKey ? checkKeptKey() : 'unknown'),
    enabled: hasKey && checkKeptKey !== null
  })
  if (!fetchRecoveryKey || !hasKey) return null
  if (match === 'stale') {
    // Neither the key nor its copy: pasted in « Verify this device », it
    // would only be refused
    return (
      <SettingsSection
        title={t('recoveryKey.title')}
        data-testid="recovery-key"
      >
        <SettingHelper>{t('recoveryKey.stale')}</SettingHelper>
      </SettingsSection>
    )
  }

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
    <SettingsSection title={t('recoveryKey.title')} data-testid="recovery-key">
      <SettingHelper>{t('recoveryKey.explain')}</SettingHelper>
      <Stack direction="row" gap={2} align="center">
        {/* Groups of four bullets, so that the row wraps and Copy stays on screen at 360 px */}
        <Typography aria-hidden="true">
          {Array.from({ length: 8 }, () => '\u2022'.repeat(4)).join(' ')}
        </Typography>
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
        data-testid="copy-recovery-key-confirm"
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
    </SettingsSection>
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
    <Dialog
      data-testid="rename-device-dialog"
      open
      onClose={onClose}
      size="small"
      aria-labelledby={titleId}
    >
      <form
        onSubmit={event => {
          event.preventDefault()
          if (!isEmpty) onRename(name)
        }}
      >
        <ClosableDialogTitle id={titleId} onClose={onClose}>
          {t('devices.renameTitle')}
        </ClosableDialogTitle>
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

/** A blocked person as a row of the contact list: avatar, name, Matrix id. */
function IgnoredPerson({ userId }: { userId: string }): ReactElement {
  const { app, accountKey } = useChatApp()
  const { data: person } = useQuery(personQuery(app, accountKey, userId))
  // The directory may not know them: the Matrix id stands for the name
  const name = person?.displayName ?? userId
  return (
    <Stack direction="row" align="center" grow gap={2}>
      <PersonAvatar name={name} mxcUrl={person?.avatarUrl ?? null} size={40} />
      <ListItemText
        primary={name}
        secondary={name === userId ? undefined : userId}
        // A long id wraps instead of being cut
        slotProps={{
          primary: { sx: { overflowWrap: 'anywhere' } },
          secondary: { sx: { overflowWrap: 'anywhere' } }
        }}
      />
    </Stack>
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
    <SettingsSection title={t('ignored.title')}>
      {ignored.length === 0 ? (
        <SettingHelper>{t('ignored.none')}</SettingHelper>
      ) : (
        <List data-testid="ignored-list">
          {ignored.map(userId => (
            <ListItem
              key={userId}
              data-testid="ignored-person"
              gutters="disabled"
            >
              <IgnoredPerson userId={userId} />
              <Button
                size="small"
                disabled={unignore.isPending}
                data-testid="ignored-unignore"
                onClick={() => {
                  unignore.mutate(userId)
                }}
              >
                {t('profile.unignore')}
              </Button>
            </ListItem>
          ))}
        </List>
      )}
    </SettingsSection>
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
    queryKey: chatKeys.ownDeviceKey(accountKey),
    queryFn: () => app.encryption.fetchOwnDeviceKey(),
    staleTime: Infinity
  })
  if (!key) return null
  return (
    <SettingsSection title={t('devices.publicKey')}>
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
          data-testid="copy-public-key"
          onClick={() => {
            void copy(key)
          }}
        >
          <Icon icon={isCopied ? Check : Copy} />
        </IconAction>
      </Stack>
      <LiveStatus text={isCopied ? t('info.copied') : ''} />
    </SettingsSection>
  )
}
