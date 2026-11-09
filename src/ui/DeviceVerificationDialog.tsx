import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useState, type ReactElement } from 'react'

import { Check, Icon } from '@linagora/twake-icons'
import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  Typography
} from '@linagora/twake-mui'

import { type DeviceVerification } from '@/domain/encryption'
import { Arriving } from '@/ds/Arriving/Arriving'
import { CameraScanner } from '@/ds/CameraScanner/CameraScanner'
import { EmojiComparison } from '@/ds/EmojiComparison/EmojiComparison'
import { Loading } from '@/ds/Loading/Loading'
import { QrCode } from '@/ds/QrCode/QrCode'
import { Stack } from '@/ds/Stack/Stack'

import { ClosableDialogTitle } from './ClosableDialogTitle'
import { useChatApp } from './chatAppContext'
import { chatKeys, refreshAccount } from './queries'
import { useI18n } from './useI18n'

/**
 * The verification with another device, wherever it starts: asked from here
 * or by the other device. Shown while it runs, and its outcome once: closing
 * the outcome forgets it in the shared worker (`verification.dismiss`).
 */
export function DeviceVerificationDialog(): ReactElement | null {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const queryClient = useQueryClient()
  const [verification, setVerification] = useState<DeviceVerification | null>(
    null
  )
  const [isDismissed, setIsDismissed] = useState(false)
  // The camera is open, reading the code of the other device
  const [isScanning, setIsScanning] = useState(false)
  const [hasCameraFailed, setHasCameraFailed] = useState(false)
  // ponytail: the presence of the API, not a permission check; a refusal
  // shows the camera message
  const canScan =
    typeof navigator !== 'undefined' && 'mediaDevices' in navigator

  useEffect(() => {
    let previous: DeviceVerification['phase'] | null = null
    const refresh = (): void => {
      void app.encryption.verification.fetch().then(next => {
        // A new verification shows again after the last one was closed
        if (next?.phase !== previous && next?.phase !== 'cancelled') {
          setIsDismissed(false)
        }
        if (next?.phase !== previous) {
          setIsScanning(false)
          setHasCameraFailed(false)
        }
        previous = next?.phase ?? null
        setVerification(next)
        if (next?.phase === 'done') {
          // The banner and every lock icon follow the new trust, and an
          // encrypted picture may be readable now
          void refreshAccount(queryClient, accountKey)
          void queryClient.invalidateQueries({
            queryKey: chatKeys.mediaAll(accountKey)
          })
        }
        return next
      })
    }
    refresh()
    return app.encryption.verification.subscribe(refresh)
  }, [app, accountKey, queryClient])

  if (!verification || isDismissed) return null
  const { phase, peer } = verification
  // The texts about a person differ from those about a device of the user
  const scope = peer ? 'verification.person' : 'verification'
  const isRunning = phase !== 'done' && phase !== 'cancelled'
  const close = (): void => {
    setIsDismissed(true)
    if (isRunning) void app.encryption.verification.cancel('pointer')
    // The shared worker keeps a finished one: forget it there, or it shows
    // again after a reload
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
        {t(`${scope}.title.${phase}`)}
      </ClosableDialogTitle>
      <DialogContent>
        <Stack gap={2}>
          {phase === 'done' ? (
            // A verified device is rare: it earns a moment of its own (D34)
            <Arriving
              from="scale(0.8)"
              ms={300}
              data-testid="verification-done"
            >
              <Typography
                component="div"
                align="center"
                color="success.main"
                aria-hidden
              >
                <Icon icon={Check} size={48} />
              </Typography>
            </Arriving>
          ) : null}
          <DialogContentText>
            {t(`${scope}.text.${phase}`, { name: peer ?? '' })}
          </DialogContentText>
          {hasCameraFailed ? (
            <DialogContentText role="alert" data-testid="camera-error">
              {t('verification.cameraError')}
            </DialogContentText>
          ) : null}
          {phase === 'comparing' ? (
            <EmojiComparison emojis={verification.emojis} />
          ) : null}
          {isScanning ? (
            <CameraScanner
              label={t('verification.cameraLabel')}
              onCode={code => {
                setIsScanning(false)
                void app.encryption.verification.scan(code, 'pointer')
              }}
              onError={() => {
                setIsScanning(false)
                setHasCameraFailed(true)
              }}
            />
          ) : phase === 'showing_qr' && verification.qrCode ? (
            <QrCode
              data={verification.qrCode}
              label={t('verification.qrLabel')}
            />
          ) : null}
          {(phase === 'waiting' ||
            phase === 'asking' ||
            phase === 'choosing' ||
            phase === 'scanned') &&
          !isScanning ? (
            <Loading label={t('common.loading')} padding={0} />
          ) : null}
        </Stack>
      </DialogContent>
      <DialogActions>
        {phase === 'incoming' ? (
          <>
            <Button onClick={close}>{t('verification.decline')}</Button>
            <Button
              variant="contained"
              data-testid="verification-accept"
              onClick={() => {
                void app.encryption.verification.accept('pointer')
              }}
            >
              {t('verification.accept')}
            </Button>
          </>
        ) : phase === 'showing_qr' || phase === 'choosing' ? (
          <>
            {canScan && !isScanning ? (
              <Button
                data-testid="verification-scan"
                onClick={() => {
                  setHasCameraFailed(false)
                  setIsScanning(true)
                }}
              >
                {t('verification.scan')}
              </Button>
            ) : null}
            <Button
              data-testid="verification-use-emojis"
              onClick={() => {
                void app.encryption.verification.useEmojis('pointer')
              }}
            >
              {t('verification.useEmojis')}
            </Button>
          </>
        ) : phase === 'qr_scanned' ? (
          <>
            <Button
              color="error"
              onClick={() => {
                void app.encryption.verification.confirmScan(false, 'pointer')
              }}
            >
              {t('verification.scanNotOk')}
            </Button>
            <Button
              variant="contained"
              data-testid="verification-scan-ok"
              onClick={() => {
                void app.encryption.verification.confirmScan(true, 'pointer')
              }}
            >
              {t('verification.scanOk')}
            </Button>
          </>
        ) : phase === 'comparing' ? (
          <>
            <Button
              color="error"
              onClick={() => {
                void app.encryption.verification.compare(false, 'pointer')
              }}
            >
              {t('verification.different')}
            </Button>
            <Button
              variant="contained"
              data-testid="verification-same"
              onClick={() => {
                void app.encryption.verification.compare(true, 'pointer')
              }}
            >
              {t('verification.same')}
            </Button>
          </>
        ) : null}
      </DialogActions>
    </Dialog>
  )
}
