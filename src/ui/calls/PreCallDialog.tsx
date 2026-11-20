import { useQuery } from '@tanstack/react-query'
import { useId, useState, type ReactElement } from 'react'

import {
  Button,
  Dialog,
  DialogActions,
  DialogContent
} from '@linagora/twake-mui'

import { CameraPreview } from '@/ds/CameraPreview/CameraPreview'
import { Stack } from '@/ds/Stack/Stack'

import { ClosableDialogTitle } from '../ClosableDialogTitle'
import { useChatApp } from '../chatAppContext'
import { roomListQuery } from '../queries'
import { useI18n } from '../useI18n'
import { PreCallBackground } from './PreCallBackground'
import {
  PreCallInfo,
  PreCallPickers,
  PreCallRefused,
  PreCallToggles
} from './PreCallControls'
import { useCall } from './useCall'
import { usePreCallDevices } from './usePreCallDevices'
import { usePreCallJoin } from './usePreCallJoin'
import { usePreCallPreview } from './usePreCallPreview'

/**
 * The screen before a call, as the one of Meet: the room as its title, who is
 * in the call, whether it is encrypted (D430, the room decides), the camera
 * preview, the switches of the microphone and the camera, the pickers of the
 * devices, « Cancel » and « Start a call » / « Join the call ». What the
 * switches say is what `join` gets; the devices picked are applied once the
 * call is joined. The camera lights up only while it is turned on here, and
 * goes out before the call opens its own. A failure is a toast, the screen
 * stays. Rendered by usePreCall (CallEntry); a frame of Meet may one day
 * replace the whole of it.
 */
export function PreCallDialog({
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
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const call = useCall(roomId)
  const titleId = useId()
  const peopleCount = call?.peopleCount ?? 0
  const { data: room } = useQuery({
    ...roomListQuery(app, accountKey),
    select: rooms => rooms.find(item => item.room.id === roomId)?.room
  })
  const [isMicrophoneOn, setIsMicrophoneOn] = useState(true)
  const [isCameraOn, setIsCameraOn] = useState(false)
  const devices = usePreCallDevices()
  const preview = usePreCallPreview(isCameraOn, devices.selected('videoinput'))
  const isEncrypted = room?.isEncrypted === true
  const withCamera = isCameraOn && !preview.isRefused
  const joinCall = usePreCallJoin({
    roomId,
    isDirect,
    isMicrophoneOn,
    withCamera,
    preview,
    devices,
    onClose
  })
  return (
    <Dialog
      data-testid="pre-call-dialog"
      open
      size="small"
      onClose={onClose}
      aria-labelledby={titleId}
    >
      <ClosableDialogTitle id={titleId} onClose={onClose}>
        {room?.name ?? t('call.title')}
      </ClosableDialogTitle>
      <DialogContent>
        <Stack gap={1.5}>
          <PreCallInfo peopleCount={peopleCount} isEncrypted={isEncrypted} />
          <CameraPreview stream={preview.stream} />
          <PreCallToggles
            microphoneLabel={t('call.microphone')}
            cameraLabel={t('call.camera')}
            isMicrophoneOn={isMicrophoneOn}
            isCameraOn={withCamera}
            isCameraDisabled={preview.isRefused}
            onMicrophone={() => {
              setIsMicrophoneOn(on => !on)
            }}
            onCamera={() => {
              setIsCameraOn(on => !on)
            }}
          />
          <PreCallRefused isRefused={preview.isRefused} />
          <PreCallPickers
            labels={{
              audioinput: t('call.microphoneDevice'),
              videoinput: t('call.cameraDevice'),
              audiooutput: t('call.speakerDevice')
            }}
            lists={devices.lists}
            selected={devices.selected}
            onChoose={devices.choose}
          />
          <PreCallBackground />
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button data-testid="pre-call-cancel" onClick={onClose}>
          {t('common.cancel')}
        </Button>
        <Button
          variant="contained"
          disabled={joinCall.isPending}
          data-testid="join-call"
          onClick={() => {
            joinCall.mutate()
          }}
        >
          {isOngoing
            ? t('call.join', { smart_count: peopleCount })
            : t('call.start')}
        </Button>
      </DialogActions>
    </Dialog>
  )
}
