import { useEffect, useState, type ReactElement } from 'react'
import { useSearchParams } from 'react-router'

import { Icon } from '@linagora/twake-icons'
import { Alert, Button } from '@linagora/twake-mui'

import { IconAction } from '@/ds/IconAction/IconAction'
import { Videocam } from '@/ds/icons'

import { useI18n } from '../useI18n'
import { PreCallDialog } from './PreCallDialog'
import { useCall, useFrameState, useIsInCall } from './useCall'
import { useIsReadOnly } from '../takeOver'

export function usePreCall(
  roomId: string,
  isDirect: boolean,
  isOngoing: boolean
): { open: () => void; dialog: ReactElement | null } {
  const [isPreparing, setIsPreparing] = useState(false)
  if (useFrameState() === 'opening' && isPreparing) setIsPreparing(false)
  return {
    open: () => {
      setIsPreparing(true)
    },
    dialog: isPreparing ? (
      <PreCallDialog
        roomId={roomId}
        isDirect={isDirect}
        isOngoing={isOngoing}
        onClose={() => {
          setIsPreparing(false)
        }}
      />
    ) : null
  }
}

export function OngoingCallBanner({
  roomId,
  isDirect
}: {
  roomId: string
  isDirect: boolean
}): ReactElement | null {
  const { t } = useI18n()
  const call = useCall(roomId)
  const preCall = usePreCall(roomId, isDirect, true)
  const isReadOnly = useIsReadOnly(roomId)
  if (!call || call.isJoined || call.peopleCount === 0 || isReadOnly)
    return null
  return (
    <>
      <Alert
        severity="success"
        square
        icon={<Icon icon={Videocam} />}
        data-testid="ongoing-call"
        action={
          <Button
            color="inherit"
            data-testid="ongoing-call-join"
            onClick={preCall.open}
          >
            {t('call.joinTitle')}
          </Button>
        }
      >
        {t('call.ongoing', { smart_count: call.peopleCount })}
      </Alert>
      {preCall.dialog}
    </>
  )
}

function readCall(
  call: { peopleCount: number; isJoined: boolean } | null | undefined,
  mayStart: boolean
): { isOngoing: boolean; canShow: boolean } {
  const isOngoing = !!call && call.peopleCount > 0
  return {
    isOngoing,
    canShow: !!call && !call.isJoined && (mayStart || isOngoing)
  }
}

function useOpenOnStartQuery(canOpen: boolean, open: () => void): void {
  const [searchParams, setSearchParams] = useSearchParams()
  const isStartAsked = searchParams.get('call') === 'start'
  useEffect(() => {
    if (!isStartAsked) return
    if (canOpen) open()
    setSearchParams(
      params => {
        params.delete('call')
        return params
      },
      { replace: true }
    )
  }, [isStartAsked, canOpen, open, setSearchParams])
}

export function CallButton({
  roomId,
  isDirect,
  isButtonHidden,
  mayStart = true
}: {
  roomId: string
  isDirect: boolean
  isButtonHidden?: boolean
  mayStart?: boolean
}): ReactElement | null {
  const { t } = useI18n()
  const call = useCall(roomId)
  const isInCall = useIsInCall(roomId)
  const isReadOnly = useIsReadOnly(roomId)
  const { isOngoing, canShow: mayShow } = readCall(call, mayStart)
  const canShow = mayShow && !isReadOnly
  const preCall = usePreCall(roomId, isDirect, isOngoing)
  useOpenOnStartQuery(canShow && !isInCall, preCall.open)
  if (!call || !canShow) return null
  if (isButtonHidden) return preCall.dialog
  const label = isOngoing
    ? t('call.join', { smart_count: call.peopleCount })
    : t('call.start')
  return (
    <>
      <IconAction label={label} data-testid="start-call" onClick={preCall.open}>
        <Icon icon={Videocam} />
      </IconAction>
      {preCall.dialog}
    </>
  )
}
