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
  isCameraOn: boolean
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
      keepCameraChoice(isCameraOn)
      preview.release()
      const result = await join(
        roomId,
        {
          ...joinChoice(),
          withMicrophone: isMicrophoneOn,
          withCamera,
          ...(withoutRing && { withoutRing })
        },
        isDirect,
        'pointer',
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
