import { type ReactElement } from 'react'

import { Button } from '@linagora/twake-mui'

import { type VerificationPhase } from '@/domain/encryption'

import { useChatApp } from './chatAppContext'
import { useI18n } from './useI18n'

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
