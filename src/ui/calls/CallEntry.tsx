import { useMutation } from '@tanstack/react-query'
import { useEffect, useId, useState, type ReactElement } from 'react'
import { useSearchParams } from 'react-router'

import { Icon } from '@linagora/twake-icons'
import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent
} from '@linagora/twake-mui'

import { IconAction } from '@/ds/IconAction/IconAction'
import { Stack } from '@/ds/Stack/Stack'
import { Videocam } from '@/ds/icons'

import { ClosableDialogTitle } from '../ClosableDialogTitle'
import { useDisplayPreferences } from '../displayPreferences'
import { formatTime } from '../format'
import { useI18n } from '../useI18n'
import {
  describeCallError,
  joinChoice,
  useCall,
  useFrameState,
  useIsInCall
} from './useCall'
import { useJoinCall } from './useJoinCall'

/** The screen before a call: `open` shows it, `dialog` is to be rendered. */
function usePreCall(
  roomId: string,
  isDirect: boolean,
  isOngoing: boolean
): { open: () => void; dialog: ReactElement | null } {
  const [isPreparing, setIsPreparing] = useState(false)
  // In the frame of Meet the screen closes as the frame starts opening, so the
  // bar of Chat (Leave) is in reach. Adjusting state during render, not in an
  // Effect: https://react.dev/learn/you-might-not-need-an-effect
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

/**
 * A green banner under the header while a call goes on in the room without
 * the user: who is in it, and « Join the call » through the screen before it.
 */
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
  if (!call || call.isJoined || call.peopleCount === 0) return null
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

/**
 * Starts or joins the call of the room, through the screen before it.
 * `?call=start` opens that screen, as a press would: Twake Space asks for it
 * (ADR 012), the user still joins with a click (D47). `isButtonHidden`:
 * that screen only, opened by Twake Space, whose own button starts calls.
 */
export function CallButton({
  roomId,
  isDirect,
  isButtonHidden = false,
  mayStart = true
}: {
  roomId: string
  isDirect: boolean
  isButtonHidden?: boolean
  /** False when the user may not post: starting a call sends a message (D105). */
  mayStart?: boolean
}): ReactElement | null {
  const { t } = useI18n()
  const call = useCall(roomId)
  const isInCall = useIsInCall(roomId)
  const isOngoing = !!call && call.peopleCount > 0
  const preCall = usePreCall(roomId, isDirect, isOngoing)
  const [searchParams, setSearchParams] = useSearchParams()
  const isStartAsked = searchParams.get('call') === 'start'
  // A call going on can always be joined; starting one needs the right to post
  const canOpen = mayStart || isOngoing
  const openPreCall = preCall.open
  useEffect(() => {
    if (!isStartAsked) return
    if (call && !call.isJoined && !isInCall && canOpen) openPreCall()
    setSearchParams(
      params => {
        params.delete('call')
        return params
      },
      { replace: true }
    )
  }, [isStartAsked, call, isInCall, canOpen, openPreCall, setSearchParams])
  if (!call || call.isJoined || !canOpen) return null
  if (isButtonHidden) return preCall.dialog
  const label =
    call.peopleCount > 0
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

/**
 * Before a call: one button, « Start a call » or « Join the call ». The room
 * decides the encryption of the call (D430). The microphone is asked for once
 * the call shows, not here.
 */
function PreCallDialog({
  roomId,
  isDirect,
  isOngoing,
  onClose
}: {
  roomId: string
  isDirect: boolean
  isOngoing: boolean
  onClose: () => void
}): ReactElement {
  const { t, lang } = useI18n()
  const { clock } = useDisplayPreferences()
  const join = useJoinCall()
  const [error, setError] = useState<string | null>(null)
  const titleId = useId()
  const joinCall = useMutation({
    mutationFn: async () =>
      join(
        roomId,
        joinChoice(),
        isDirect,
        'pointer',
        // Opens the thread of a call it starts in a channel (D105)
        t('call.threadRoot', { time: formatTime(Date.now(), lang, clock) })
      ),
    onMutate: () => {
      setError(null)
    },
    onSuccess: result => {
      if (!result) return
      if (result.ok) onClose()
      else setError(describeCallError(result.error, t))
    }
  })
  const isJoining = joinCall.isPending

  return (
    <Dialog
      data-testid="pre-call-dialog"
      open
      size="small"
      onClose={onClose}
      aria-labelledby={titleId}
    >
      <ClosableDialogTitle id={titleId} onClose={onClose}>
        {isOngoing ? t('call.joinTitle') : t('call.prepare')}
      </ClosableDialogTitle>
      <DialogContent>
        <Stack gap={1.5}>
          {error ? (
            <Alert severity="error" role="alert" data-testid="call-error">
              {error}
            </Alert>
          ) : null}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button
          variant="contained"
          disabled={isJoining}
          data-testid="join-call"
          onClick={() => {
            joinCall.mutate()
          }}
        >
          {isOngoing ? t('call.joinTitle') : t('call.start')}
        </Button>
      </DialogActions>
    </Dialog>
  )
}
