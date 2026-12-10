import { useId, type ReactElement } from 'react'

import { Icon } from '@linagora/twake-icons'
import { Button, TextField, Typography } from '@linagora/twake-mui'

import {
  type CallDeviceKind,
  type CallDevices,
  type MediaDevice
} from '@/domain/call'
import { CameraPreviewButton } from '@/ds/CameraPreview/CameraPreview'
import { EqualColumns } from '@/ds/EqualColumns/EqualColumns'
import { Mic, MicOff, Videocam, VideocamOff } from '@/ds/icons'

import { useI18n } from '../useI18n'

/**
 * The two switches of the screen before a call, as round toggle buttons drawn
 * over the camera tile (the children of CameraPreview, which lays them at its
 * bottom centre): their name stays, `aria-pressed` says the state, red when
 * off. A refused camera is disabled.
 * Used by: PreCallDialog.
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
    <>
      <CameraPreviewButton
        label={microphoneLabel}
        aria-pressed={isMicrophoneOn}
        isDanger={!isMicrophoneOn}
        data-testid="precall-microphone"
        onClick={onMicrophone}
      >
        <Icon icon={isMicrophoneOn ? Mic : MicOff} />
      </CameraPreviewButton>
      <CameraPreviewButton
        label={cameraLabel}
        aria-pressed={isCameraOn}
        isDanger={!isCameraOn}
        disabled={isCameraDisabled}
        data-testid="precall-camera"
        onClick={onCamera}
      >
        <Icon icon={isCameraOn ? Videocam : VideocamOff} />
      </CameraPreviewButton>
    </>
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
 * The three pickers of the screen before a call (microphone, speaker, camera,
 * as the pre-join of Meet), in one row of equal widths under the camera tile,
 * stacked where the dialog is narrow (EqualColumns). Fed by the lists of
 * usePreCallDevices. A kind without a device (a browser that cannot choose
 * its speaker) has no picker.
 * Used by: PreCallDialog.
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
    <EqualColumns>
      {(['audioinput', 'audiooutput', 'videoinput'] as const).map(kind => (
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
    </EqualColumns>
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

/**
 * « Cancel » and « Start a call » / « Join the call (N) » at the foot of the
 * screen before a call; the join cannot be pressed twice while it is pending.
 * Used by: PreCallDialog (in its DialogActions).
 */
export function PreCallActions({
  isOngoing,
  peopleCount,
  isPending,
  onCancel,
  onJoin,
  onStartQuiet
}: {
  isOngoing: boolean
  peopleCount: number
  isPending: boolean
  onCancel: () => void
  onJoin: () => void
  /** Set when the call starts and may ring: « Start without ringing ». */
  onStartQuiet?: () => void
}): ReactElement {
  const { t } = useI18n()
  return (
    <>
      <Button data-testid="pre-call-cancel" onClick={onCancel}>
        {t('common.cancel')}
      </Button>
      {onStartQuiet ? (
        <Button
          disabled={isPending}
          data-testid="start-call-quiet"
          onClick={onStartQuiet}
        >
          {t('call.startQuiet')}
        </Button>
      ) : null}
      <Button
        variant="contained"
        disabled={isPending}
        data-testid="join-call"
        onClick={onJoin}
      >
        {isOngoing
          ? t('call.join', { smart_count: peopleCount })
          : // With the quiet button beside it, « Start a call » would wrap at 390 px.
            t(onStartQuiet ? 'call.ring' : 'call.start')}
      </Button>
    </>
  )
}
