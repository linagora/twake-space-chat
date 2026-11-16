import { useState, type ReactElement } from 'react'

import { Check, Icon } from '@linagora/twake-icons'
import {
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  Typography
} from '@linagora/twake-mui'

import {
  type DeviceVerification,
  type VerificationPhase
} from '@/domain/encryption'
import { Arriving } from '@/ds/Arriving/Arriving'
import { CameraScanner } from '@/ds/CameraScanner/CameraScanner'
import { DecimalComparison } from '@/ds/DecimalComparison/DecimalComparison'
import { EmojiComparison } from '@/ds/EmojiComparison/EmojiComparison'
import { Loading } from '@/ds/Loading/Loading'
import { QrCode } from '@/ds/QrCode/QrCode'
import { Stack } from '@/ds/Stack/Stack'

import { ClosableDialogTitle } from './ClosableDialogTitle'
import { VerificationActions } from './VerificationActions'
import { useChatApp } from './chatAppContext'
import { useDeviceVerification } from './useDeviceVerification'
import { useI18n } from './useI18n'

const WAITING_PHASES: readonly VerificationPhase[] = [
  'waiting',
  'asking',
  'choosing',
  'scanned'
]

/** Still running: closing it cancels it on both devices. */
function isRunning(phase: VerificationPhase): boolean {
  return phase !== 'done' && phase !== 'cancelled'
}

/**
 * The key of the texts of a phase: comparing the numbers, not the emojis,
 * when the other device negotiated only the decimal SAS.
 */
function textKey({ phase, emojis, decimals }: DeviceVerification): string {
  return phase === 'comparing' && decimals && emojis.length === 0
    ? 'comparing_digits'
    : phase
}

/** The texts about a person differ from those about a device of the user. */
function textScope(peer: string | undefined): string {
  return peer ? 'verification.person' : 'verification'
}

// ponytail: the presence of the API, not a permission check; a refusal shows
// the camera message. Read at render, not at import, so a test can stub it.
function hasCamera(): boolean {
  return typeof navigator !== 'undefined' && 'mediaDevices' in navigator
}

/** A verified device is rare: it earns a moment of its own (D34). */
function VerifiedMark(): ReactElement {
  return (
    <Arriving from="scale(0.8)" ms={300} data-testid="verification-done">
      <Typography
        component="div"
        align="center"
        color="success.main"
        aria-hidden
      >
        <Icon icon={Check} size={48} />
      </Typography>
    </Arriving>
  )
}

/** Under the text: the camera, the QR code, the emojis or a spinner. */
function VerificationMedia({
  verification,
  isScanning,
  onCode,
  onCameraError
}: {
  verification: DeviceVerification
  isScanning: boolean
  onCode: (code: Uint8Array) => void
  onCameraError: () => void
}): ReactElement | null {
  const { t } = useI18n()
  const { phase, qrCode, emojis, decimals } = verification
  if (isScanning) {
    return (
      <CameraScanner
        label={t('verification.cameraLabel')}
        onCode={onCode}
        onError={onCameraError}
      />
    )
  }
  if (phase === 'comparing') {
    return decimals && emojis.length === 0 ? (
      <DecimalComparison decimals={decimals} />
    ) : (
      <EmojiComparison emojis={emojis} />
    )
  }
  if (phase === 'showing_qr' && qrCode) {
    return <QrCode data={qrCode} label={t('verification.qrLabel')} />
  }
  return WAITING_PHASES.includes(phase) ? (
    <Loading label={t('common.loading')} padding={0} />
  ) : null
}

/**
 * The content and the buttons of one phase. Keyed by the phase in the
 * dialog, so the camera closes and its error clears when the phase changes.
 */
function VerificationPhaseView({
  verification,
  onDecline
}: {
  verification: DeviceVerification
  onDecline: () => void
}): ReactElement {
  const { t } = useI18n()
  const { app } = useChatApp()
  // The camera is open, reading the code of the other device
  const [isScanning, setIsScanning] = useState(false)
  const [hasCameraFailed, setHasCameraFailed] = useState(false)
  const { phase, peer } = verification
  return (
    <>
      <DialogContent>
        <Stack gap={2}>
          {phase === 'done' ? <VerifiedMark /> : null}
          <DialogContentText>
            {t(`${textScope(peer)}.text.${textKey(verification)}`, {
              name: peer ?? ''
            })}
          </DialogContentText>
          {hasCameraFailed ? (
            <DialogContentText role="alert" data-testid="camera-error">
              {t('verification.cameraError')}
            </DialogContentText>
          ) : null}
          <VerificationMedia
            verification={verification}
            isScanning={isScanning}
            onCode={code => {
              setIsScanning(false)
              void app.encryption.verification.scan(code, 'pointer')
            }}
            onCameraError={() => {
              setIsScanning(false)
              setHasCameraFailed(true)
            }}
          />
        </Stack>
      </DialogContent>
      <DialogActions>
        <VerificationActions
          phase={phase}
          canScan={hasCamera() && !isScanning}
          onDecline={onDecline}
          onScan={() => {
            setHasCameraFailed(false)
            setIsScanning(true)
          }}
        />
      </DialogActions>
    </>
  )
}

/**
 * The verification with another device, wherever it starts: asked from here
 * or by the other device. Shown while it runs, and its outcome once.
 *
 * How it works: `useDeviceVerification` follows the verification of the
 * shared worker; the body of each phase is remounted with a `key` when the
 * phase changes. Closing a running verification cancels it; closing its
 * outcome forgets it in the shared worker (`verification.dismiss`), or it
 * would show again after a reload.
 *
 * Used by: RoomsScreen.
 */
export function DeviceVerificationDialog(): ReactElement | null {
  const { t } = useI18n()
  const { app } = useChatApp()
  const { verification, hide } = useDeviceVerification()
  if (!verification) return null
  const { phase, peer } = verification
  const close = (): void => {
    hide()
    if (isRunning(phase)) void app.encryption.verification.cancel('pointer')
    else void app.encryption.verification.dismiss()
  }

  return (
    <Dialog
      open
      size="small"
      onClose={close}
      aria-labelledby="verification-title"
      // Never on the overlay of Twake Space (D111): the camera that scans
      // the QR code is the one Twake Space gives the frame of Chat
      container={() => document.body}
      data-testid="verification-dialog"
    >
      <ClosableDialogTitle id="verification-title" onClose={close}>
        {t(`${textScope(peer)}.title.${textKey(verification)}`)}
      </ClosableDialogTitle>
      <VerificationPhaseView
        key={phase}
        verification={verification}
        onDecline={close}
      />
    </Dialog>
  )
}
