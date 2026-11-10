import { type ReactElement } from 'react'

import { Button } from '@linagora/twake-mui'

import { type VerificationPhase } from '@/domain/encryption'

import { useChatApp } from './chatAppContext'
import { useI18n } from './useI18n'

/** The other device asks: decline closes the dialog, accept goes on. */
function IncomingActions({
  onDecline
}: {
  onDecline: () => void
}): ReactElement {
  const { t } = useI18n()
  const { app } = useChatApp()
  return (
    <>
      <Button data-testid="verification-decline" onClick={onDecline}>
        {t('verification.decline')}
      </Button>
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
  )
}

/** Scan the code of the other device, when there is a camera, or emojis. */
function MethodActions({
  canScan,
  onScan
}: {
  canScan: boolean
  onScan: () => void
}): ReactElement {
  const { t } = useI18n()
  const { app } = useChatApp()
  return (
    <>
      {canScan ? (
        <Button data-testid="verification-scan" onClick={onScan}>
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
  )
}

/** A yes/no question: the no in red, the yes as the main button. */
function AnswerActions({
  noLabel,
  yesLabel,
  noTestId,
  yesTestId,
  onAnswer
}: {
  noLabel: string
  yesLabel: string
  noTestId: string
  yesTestId: string
  onAnswer: (isYes: boolean) => void
}): ReactElement {
  const { t } = useI18n()
  return (
    <>
      <Button
        color="error"
        data-testid={noTestId}
        onClick={() => {
          onAnswer(false)
        }}
      >
        {t(noLabel)}
      </Button>
      <Button
        variant="contained"
        data-testid={yesTestId}
        onClick={() => {
          onAnswer(true)
        }}
      >
        {t(yesLabel)}
      </Button>
    </>
  )
}

/**
 * The buttons of the verification dialog for its phase: accept an incoming
 * request, choose the QR code or the emojis, confirm a scan, compare the
 * emojis; none while waiting or once finished.
 *
 * How it works: a switch on the phase picks one small component per step;
 * each button calls the verification use case of `ChatApp` with the input
 * `pointer`.
 *
 * Used by: DeviceVerificationDialog.
 *
 * @param canScan - a camera is there and not already reading.
 */
export function VerificationActions({
  phase,
  canScan,
  onDecline,
  onScan
}: {
  phase: VerificationPhase
  canScan: boolean
  onDecline: () => void
  onScan: () => void
}): ReactElement | null {
  const { app } = useChatApp()
  const { verification } = app.encryption
  switch (phase) {
    case 'incoming':
      return <IncomingActions onDecline={onDecline} />
    case 'showing_qr':
    case 'choosing':
      return <MethodActions canScan={canScan} onScan={onScan} />
    case 'qr_scanned':
      return (
        <AnswerActions
          noLabel="verification.scanNotOk"
          yesLabel="verification.scanOk"
          noTestId="verification-scan-not-ok"
          yesTestId="verification-scan-ok"
          onAnswer={isOk => void verification.confirmScan(isOk, 'pointer')}
        />
      )
    case 'comparing':
      return (
        <AnswerActions
          noLabel="verification.different"
          yesLabel="verification.same"
          noTestId="verification-different"
          yesTestId="verification-same"
          onAnswer={isSame => void verification.compare(isSame, 'pointer')}
        />
      )
    default:
      return null
  }
}
