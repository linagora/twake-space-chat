import { useQuery } from '@tanstack/react-query'
import { useId, useState, type ReactElement } from 'react'

import { Dialog, DialogActions, DialogContent } from '@linagora/twake-mui'

import { CameraPreview } from '@/ds/CameraPreview/CameraPreview'
import { Stack } from '@/ds/Stack/Stack'

import { ClosableDialogTitle } from '../ClosableDialogTitle'
import { useChatApp } from '../chatAppContext'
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

/**
 * What the dark tile says: nothing while the camera is wanted and not there
 * yet (opening, changing camera, handed to the call), since it is not off;
 * « Camera off » otherwise (switch off, refused, no call controls).
 */
function offLabelOf(
  isWanted: boolean,
  attach: unknown,
  label: string
): string | null {
  return isWanted && !attach ? null : label
}

/**
 * The title of the screen: the name of the room, the generic title while the
 * room is not known and for a room named ''.
 */
function titleOf(name: string | undefined, fallback: string): string {
  return (name ?? '') || fallback
}

/**
 * The screen before a call, laid out as the pre-join of Meet: the room as its
 * title, who is in the call, whether it is encrypted (D430, the room
 * decides), a large 16:9 camera tile (ds/CameraPreview) with the switches of
 * the microphone and the camera over its bottom centre and the background
 * button over its bottom right, the pickers of the devices in one row under
 * it, « Cancel » and « Start a call » / « Join the call ». A wide dialog
 * (`large` of twake-mui, full screen on a phone) so the tile is large. What
 * the switches say is what `join` gets; the camera switch opens as the last
 * call joined from here left it (preCallCameraChoice); the devices picked are
 * applied once the call is joined. The camera is the one of the media of calls
 * (usePreCallPreview), so the tile shows the blur picked; it lights up only
 * while it is turned on here, once the devices are listed (the camera shown
 * is the one of the picker, opened once), and goes out before the call opens
 * its own. A failure is a toast, the screen stays.
 * Used by: usePreCall (CallEntry); a frame of Meet may one day replace the
 * whole of it.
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
  // Read once, at opening: the switch as the previous meeting left it
  const [isCameraOn, setIsCameraOn] = useState(readCameraChoice)
  const devices = usePreCallDevices()
  const preview = usePreCallPreview(
    // Not before the lists: the camera in use would come after a first one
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
          // A call that goes on never rings again; a voice room never rings (D61)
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
