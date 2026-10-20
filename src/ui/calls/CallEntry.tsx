import { useMutation } from '@tanstack/react-query'
import { useEffect, useId, useState, type ReactElement } from 'react'
import { useSearchParams } from 'react-router'

import { Cross, Icon } from '@linagora/twake-icons'
import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Typography
} from '@linagora/twake-mui'

import { IconAction } from '@/ds/IconAction/IconAction'
import { Stack } from '@/ds/Stack/Stack'
import { Videocam } from '@/ds/icons'

import { useChatApp } from '../chatAppContext'
import { useDisplayPreferences } from '../displayPreferences'
import { formatTime } from '../format'
import { useI18n } from '../useI18n'
import { describeCallError, joinChoice, useCall, useIsInCall } from './useCall'

/** The screen before a call: `open` shows it, `dialog` is to be rendered. */
export function usePreCall(
  roomId: string,
  isDirect: boolean,
  isOngoing: boolean
): { open: () => void; dialog: ReactElement | null } {
  const [isPreparing, setIsPreparing] = useState(false)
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
 * `isStartHidden`: no button to start (a channel starts from the « … » menu,
 * D197), the button stays for a call to join; `?call=start` still works.
 */
export function CallButton({
  roomId,
  isDirect,
  isButtonHidden = false,
  isStartHidden = false,
  mayStart = true
}: {
  roomId: string
  isDirect: boolean
  isButtonHidden?: boolean
  isStartHidden?: boolean
  /** False when the user may not post: starting a call sends a message (D105). */
  mayStart?: boolean
}): ReactElement | null {
  const { t } = useI18n()
  const call = useCall(roomId)
  const isInCall = useIsInCall(roomId)
  const preCall = usePreCall(roomId, isDirect, (call?.peopleCount ?? 0) > 0)
  const [searchParams, setSearchParams] = useSearchParams()
  const isStartAsked = searchParams.get('call') === 'start'
  // A call going on can always be joined; starting one needs the right to post
  const canOpen = mayStart || (call?.peopleCount ?? 0) > 0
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
  if (isButtonHidden || (isStartHidden && call.peopleCount === 0))
    return preCall.dialog
  const label =
    call.peopleCount > 0
      ? t('call.join', { smart_count: call.peopleCount })
      : t('call.start')
  return (
    <>
      <IconAction label={label} data-testid="start-call" onClick={preCall.open}>
        <Icon icon={Videocam} size={24} />
      </IconAction>
      {preCall.dialog}
    </>
  )
}

/**
 * Before a call, as two buttons: « Join the call » in the clear, with what
 * Meet does (recording, captions, transcription), or « Encrypt the call »
 * end to end, whose cost the red notice states. Joining a call going on
 * follows the choice of whoever started it. The microphone is asked for once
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
  const { app } = useChatApp()
  const [error, setError] = useState<string | null>(null)
  const titleId = useId()
  const joinCall = useMutation({
    mutationFn: async (isEncrypted: boolean) =>
      app.calls.callControls?.join(
        roomId,
        joinChoice(isEncrypted),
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
  const join = (isEncrypted: boolean): void => {
    joinCall.mutate(isEncrypted)
  }

  return (
    <Dialog open size="small" onClose={onClose} aria-labelledby={titleId}>
      <Stack direction="row" align="center" justify="space-between">
        <DialogTitle id={titleId}>
          {isOngoing ? t('call.joinTitle') : t('call.prepare')}
        </DialogTitle>
        <Stack paddingX={1.5}>
          <IconAction
            label={t('common.close')}
            data-testid="call-dialog-close"
            onClick={onClose}
          >
            <Icon icon={Cross} />
          </IconAction>
        </Stack>
      </Stack>
      <DialogContent>
        <Stack gap={1.5}>
          {isOngoing ? (
            <Typography variant="body2">{t('call.followsChoice')}</Typography>
          ) : (
            <Alert severity="error" data-testid="call-encrypted-warning">
              {t('call.encryptedHint')}
            </Alert>
          )}
          {error ? (
            <Alert severity="error" role="alert" data-testid="call-error">
              {error}
            </Alert>
          ) : null}
        </Stack>
      </DialogContent>
      <DialogActions>
        {isOngoing ? null : (
          <Button
            variant="outlined"
            disabled={isJoining}
            data-testid="call-encrypt"
            onClick={() => {
              join(true)
            }}
          >
            {t('call.encrypt')}
          </Button>
        )}
        <Button
          variant="contained"
          disabled={isJoining}
          data-testid="join-call"
          onClick={() => {
            // Joining a call going on follows its choice, whatever this says
            join(false)
          }}
        >
          {t('call.joinTitle')}
        </Button>
      </DialogActions>
    </Dialog>
  )
}
