import { useId, type ReactElement } from 'react'

import { Icon } from '@linagora/twake-icons'
import { TextField, Typography } from '@linagora/twake-mui'

import {
  type CallDeviceKind,
  type CallDevices,
  type MediaDevice
} from '@/domain/call'
import { IconAction } from '@/ds/IconAction/IconAction'
import { Stack } from '@/ds/Stack/Stack'
import { Mic, MicOff, Videocam, VideocamOff } from '@/ds/icons'

import { useI18n } from '../useI18n'

/**
 * The two switches of the screen before a call, as toggle buttons: their name
 * stays, `aria-pressed` says the state. A refused camera is disabled.
 */
export function PreCallToggles({
  microphoneLabel,
  cameraLabel,
  isMicrophoneOn,
  isCameraOn,
  isCameraDisabled,
  onMicrophone,
  onCamera
}: {
  microphoneLabel: string
  cameraLabel: string
  isMicrophoneOn: boolean
  isCameraOn: boolean
  isCameraDisabled: boolean
  onMicrophone: () => void
  onCamera: () => void
}): ReactElement {
  return (
    <Stack direction="row" gap={1} justify="center">
      <IconAction
        label={microphoneLabel}
        aria-pressed={isMicrophoneOn}
        color={isMicrophoneOn ? 'default' : 'error'}
        data-testid="precall-microphone"
        onClick={onMicrophone}
      >
        <Icon icon={isMicrophoneOn ? Mic : MicOff} />
      </IconAction>
      <IconAction
        label={cameraLabel}
        aria-pressed={isCameraOn}
        color={isCameraOn ? 'default' : 'error'}
        disabled={isCameraDisabled}
        data-testid="precall-camera"
        onClick={onCamera}
      >
        <Icon icon={isCameraOn ? Videocam : VideocamOff} />
      </IconAction>
    </Stack>
  )
}

/**
 * A native select of devices (a native one is reachable on every platform).
 * Nothing when there is no device to choose from.
 */
export function PreCallPicker({
  label,
  testId,
  devices,
  value,
  onChange
}: {
  label: string
  testId: string
  devices: readonly MediaDevice[]
  value: string | undefined
  onChange: (id: string) => void
}): ReactElement | null {
  const id = useId()
  if (devices.length === 0) return null
  return (
    <TextField
      select
      id={id}
      data-testid={testId}
      label={label}
      size="small"
      fullWidth
      value={value ?? ''}
      slotProps={{ select: { native: true } }}
      onChange={event => {
        onChange(event.target.value)
      }}
    >
      {devices.map(device => (
        <option key={device.id} value={device.id}>
          {device.label}
        </option>
      ))}
    </TextField>
  )
}

/** Static test id of each picker, read by the click capture (D404). */
const PICKER_TEST_IDS = {
  audioinput: 'call-device-picker-audioinput',
  videoinput: 'call-device-picker-videoinput',
  audiooutput: 'call-device-picker-audiooutput'
} as const satisfies Record<CallDeviceKind, string>

/**
 * The three pickers of the screen before a call, fed by the lists of
 * usePreCallDevices. A kind without a device (a browser that cannot choose
 * its speaker) has no picker.
 */
export function PreCallPickers({
  labels,
  lists,
  selected,
  onChoose
}: {
  labels: Record<CallDeviceKind, string>
  lists: Partial<Record<CallDeviceKind, CallDevices>>
  selected: (kind: CallDeviceKind) => string | undefined
  onChoose: (kind: CallDeviceKind, id: string) => void
}): ReactElement {
  return (
    <>
      {(['audioinput', 'videoinput', 'audiooutput'] as const).map(kind => (
        <PreCallPicker
          key={kind}
          label={labels[kind]}
          testId={PICKER_TEST_IDS[kind]}
          devices={lists[kind]?.devices ?? []}
          value={selected(kind)}
          onChange={id => {
            onChoose(kind, id)
          }}
        />
      ))}
    </>
  )
}

/** Who is in the call and whether it is end-to-end encrypted (D430). */
export function PreCallInfo({
  peopleCount,
  isEncrypted
}: {
  peopleCount: number
  isEncrypted: boolean
}): ReactElement {
  const { t } = useI18n()
  return (
    <>
      {peopleCount > 0 ? (
        <Typography variant="body2">
          {t('call.ongoing', { smart_count: peopleCount })}
        </Typography>
      ) : null}
      {isEncrypted ? (
        <Typography variant="body2" color="text.secondary">
          {t('call.preCall.encrypted')}
        </Typography>
      ) : null}
    </>
  )
}

/** Says why the camera switch is off when the browser refused the camera. */
export function PreCallRefused({
  isRefused
}: {
  isRefused: boolean
}): ReactElement | null {
  const { t } = useI18n()
  return isRefused ? (
    <Typography variant="body2" color="text.secondary">
      {t('call.preCall.cameraRefused')}
    </Typography>
  ) : null
}
