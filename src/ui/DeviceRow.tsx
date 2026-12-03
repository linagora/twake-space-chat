import { type ReactElement } from 'react'

import { Icon, Pen } from '@linagora/twake-icons'
import { Button, Chip, ListItem, ListItemText } from '@linagora/twake-mui'

import { isNotificationService, type Device } from '@/domain/encryption'
import { IconAction } from '@/ds/IconAction/IconAction'
import { Stack } from '@/ds/Stack/Stack'

import { formatAge } from './format'
import { useI18n } from './useI18n'

interface DeviceRowProps {
  device: Device
  onRename: (device: Device) => void
  /** `null` asks another device of the user, for this one. */
  onVerify: (deviceId: string | null) => void
  onBlock: (device: Device) => void
  onSignOut: (device: Device) => void
}

/** The chip that says whether a device is trusted, can be, or has no keys. */
function TrustChip({ device }: { device: Device }): ReactElement {
  const { t } = useI18n()
  const text = device.isVerified
    ? t('devices.verified')
    : device.hasEncryption
      ? t('devices.unverified')
      : t('devices.noEncryption')
  return (
    <Chip
      size="small"
      color={device.isVerified ? 'success' : 'warning'}
      variant="outlined"
      label={text}
    />
  )
}

/**
 * The actions on another device: Verify (never on a notification service,
 * which cannot answer a verification), Block, Sign out.
 */
function OtherDeviceActions({
  device,
  onVerify,
  onBlock,
  onSignOut
}: Omit<DeviceRowProps, 'onRename'>): ReactElement {
  const { t } = useI18n()
  const canVerify =
    !device.isVerified && device.hasEncryption && !isNotificationService(device)
  return (
    <Stack direction="row" wrap gap={1}>
      {canVerify ? (
        <Button
          size="small"
          data-testid="device-verify"
          onClick={() => {
            onVerify(device.id)
          }}
        >
          {t('devices.verify')}
        </Button>
      ) : null}
      {device.hasEncryption ? (
        <Button
          size="small"
          data-testid="device-block"
          onClick={() => {
            onBlock(device)
          }}
        >
          {device.isBlocked ? t('devices.unblock') : t('devices.block')}
        </Button>
      ) : null}
      <Button
        size="small"
        color="error"
        data-testid="device-sign-out"
        onClick={() => {
          onSignOut(device)
        }}
      >
        {t('devices.signOut')}
      </Button>
    </Stack>
  )
}

/** One device of the user: its name, trust, last seen, and its actions. */
export function DeviceRow(props: DeviceRowProps): ReactElement {
  const { device, onRename, onVerify } = props
  const { t, lang } = useI18n()
  const name = device.name ?? t('devices.unnamed')
  return (
    <ListItem data-testid="device" gutters="disabled">
      {/* Not a secondaryAction: absolute, it covered the name on a phone */}
      <Stack
        direction="row"
        wrap
        grow
        gap={1}
        align="center"
        justify="space-between"
      >
        <ListItemText
          primary={
            <Stack direction="row" wrap gap={1} align="center">
              <span>{name}</span>
              <IconAction
                size="small"
                label={t('devices.rename', { name })}
                data-testid="device-rename"
                onClick={() => {
                  onRename(device)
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
              <TrustChip device={device} />
            </Stack>
          }
          secondary={
            // The id stays for support, small and grey under the name
            device.lastSeenAt
              ? `${t('devices.lastSeen', {
                  when: formatAge(device.lastSeenAt, Date.now(), lang)
                })} · ${device.id}`
              : device.id
          }
        />
        {device.isCurrent ? (
          device.isVerified ? null : (
            <Button
              size="small"
              data-testid="device-use-other"
              onClick={() => {
                onVerify(null)
              }}
            >
              {t('security.useOtherDevice')}
            </Button>
          )
        ) : (
          <OtherDeviceActions {...props} />
        )}
      </Stack>
    </ListItem>
  )
}
