import { useMutation } from '@tanstack/react-query'

import { useChatApp } from '../chatAppContext'
import { useDisplayPreferences } from '../displayPreferences'
import { formatTime } from '../format'
import { showToast } from '../toasts'
import { useI18n } from '../useI18n'
import { keepCameraChoice } from './preCallCameraChoice'
import { describeCallError, joinChoice } from './useCall'
import { useCallWindowAtClick, useJoinCall } from './useJoinCall'
import { type usePreCallDevices } from './usePreCallDevices'
import { type usePreCallPreview } from './usePreCallPreview'

/**
 * Joins the call with the switches of the screen before it. The preview
 * camera goes out first (the call opens its own); once joined, the devices
 * the user picked are applied (`switchDevice`, D570) and the screen closes.
 * A failure is a toast, the preview comes back and the screen stays, so the
 * user can try again; `isPending` blocks a second press meanwhile. The press
 * also keeps the camera switch for the next meeting (preCallCameraChoice);
 * closing the screen any other way keeps nothing. With « Pop calls out into
 * a window » on, the press asks for the window of the call first: the
 * mutation runs after a few microtasks, too late for the browser.
 * Used by: PreCallDialog.
 */
export function usePreCallJoin({
  roomId,
  isDirect,
  isMicrophoneOn,
  isCameraOn,
  withCamera,
  preview,
  devices,
  onClose
}: {
  roomId: string
  isDirect: boolean
  isMicrophoneOn: boolean
  /** What the camera switch asks for, kept for the next meeting. */
  isCameraOn: boolean
  /** Whether the call gets the camera: false too when the browser refused. */
  withCamera: boolean
  preview: ReturnType<typeof usePreCallPreview>
  devices: ReturnType<typeof usePreCallDevices>
  onClose: () => void
}): { mutate: (withoutRing?: true) => void; isPending: boolean } {
  const { t, lang } = useI18n()
  const { clock } = useDisplayPreferences()
  const { app } = useChatApp()
  const join = useJoinCall()
  const openCallWindow = useCallWindowAtClick()
  const mutation = useMutation({
    mutationFn: async (withoutRing?: true) => {
      // The wish of the switch, not `withCamera`: a camera the browser
      // refused this time is asked for again at the next meeting
      keepCameraChoice(isCameraOn)
      preview.release()
      const result = await join(
        roomId,
        {
          ...joinChoice(),
          withMicrophone: isMicrophoneOn,
          withCamera,
          // MSC4075 `notification`: the call starts with no ring
          ...(withoutRing && { withoutRing })
        },
        isDirect,
        'pointer',
        // Opens the thread of a call it starts in a channel (D105)
        t('call.threadRoot', { time: formatTime(Date.now(), lang, clock) })
      )
      if (result?.ok) {
        await Promise.all(
          devices.changes().map(async ([kind, id]) => {
            await app.calls.callControls?.switchDevice(kind, id, 'pointer')
          })
        )
      }
      return result
    },
    onSuccess: result => {
      if (!result) return
      if (result.ok) {
        onClose()
        return
      }
      preview.resume()
      showToast({
        message: describeCallError(result.error, t, result.status),
        isError: true
      })
    }
  })
  return {
    mutate: withoutRing => {
      openCallWindow()
      mutation.mutate(withoutRing)
    },
    isPending: mutation.isPending
  }
}
