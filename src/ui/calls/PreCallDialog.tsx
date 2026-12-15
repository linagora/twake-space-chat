import { useQuery } from '@tanstack/react-query'
import { useId, useState, type ReactElement } from 'react'

import { Dialog, DialogActions, DialogContent } from '@linagora/twake-mui'

import { CameraPreview } from '@/ds/CameraPreview/CameraPreview'
import { Stack } from '@/ds/Stack/Stack'

import { ClosableDialogTitle } from '../ClosableDialogTitle'
import { useChatApp } from '../chatAppContext'
import { useIntentCallOverlay } from '../intentCallOverlay'
import { roomListQuery } from '../queries'
import { useI18n } from '../useI18n'
import { PreCallBackground } from './PreCallBackground'
import {
  PreCallActions,
  PreCallInfo,
  PreCallPickers,
  PreCallRefused,
  PreCallToggles
} from './PreCallControls'
import { readCameraChoice } from './preCallCameraChoice'
import { useCall } from './useCall'
import { usePreCallDevices } from './usePreCallDevices'
import { usePreCallJoin } from './usePreCallJoin'
import { usePreCallPreview } from './usePreCallPreview'

function offLabelOf(
  isWanted: boolean,
  attach: unknown,
  label: string
): string | null {
  return isWanted && !attach ? null : label
}

function titleOf(name: string | undefined, fallback: string): string {
  return (name ?? '') || fallback
}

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
  const overlay = useIntentCallOverlay()
  const call = useCall(roomId)
  const titleId = useId()
  const peopleCount = call?.peopleCount ?? 0
  const { data: room } = useQuery({
    ...roomListQuery(app, accountKey),
    select: rooms => rooms.find(item => item.room.id === roomId)?.room
  })
  const [isMicrophoneOn, setIsMicrophoneOn] = useState(true)
  const [isCameraOn, setIsCameraOn] = useState(readCameraChoice)
  const devices = usePreCallDevices()
  const preview = usePreCallPreview(
    isCameraOn && devices.isListed,
    devices.selected('videoinput')
  )
  const isEncrypted = room?.isEncrypted === true
  const withCamera = isCameraOn && !preview.isRefused
  const joinCall = usePreCallJoin({
    roomId,
    isDirect,
    isMicrophoneOn,
    isCameraOn,
    withCamera,
    preview,
    devices,
    onClose
  })
  return (
    <Dialog
      data-testid="pre-call-dialog"
      open
      size="large"
      {...overlay}
      onClose={onClose}
      aria-labelledby={titleId}
    >
      <ClosableDialogTitle id={titleId} onClose={onClose}>
        {titleOf(room?.name, t('call.title'))}
      </ClosableDialogTitle>
      <DialogContent>
        <Stack gap={1.5}>
          <PreCallInfo peopleCount={peopleCount} isEncrypted={isEncrypted} />
          <CameraPreview
            data-testid="precall-preview"
            attach={preview.attach}
            offLabel={offLabelOf(
              withCamera,
              preview.attach,
              t('call.preCall.cameraOff')
            )}
            corner={<PreCallBackground />}
          >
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
          </CameraPreview>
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
        </Stack>
      </DialogContent>
      <DialogActions>
        <PreCallActions
          isOngoing={isOngoing}
          peopleCount={peopleCount}
          isPending={joinCall.isPending}
          onCancel={onClose}
          onJoin={() => {
            joinCall.mutate()
          }}
          onStartQuiet={
            isOngoing || room?.isVoice
              ? undefined
              : () => {
                  joinCall.mutate(true)
                }
          }
        />
      </DialogActions>
    </Dialog>
  )
}
