import { useEffect, useRef, useState } from 'react'

/**
 * The camera of the screen before a call, for the preview only. It opens the
 * camera while `isOn` (and not `isReleased`) with `getUserMedia` and puts it
 * out when that stops, the camera changes or the screen goes. The browser is
 * asked for nothing until `isOn`. A refusal is `isRefused`: the screen turns
 * the switch off and says why. `release` puts the camera out at once, before
 * the call opens its own; `resume` brings the preview back if the join failed.
 *
 * Why an Effect: it synchronises with the camera of the browser, an external
 * thing, and must clean up (https://react.dev/learn/you-might-not-need-an-effect).
 * Used by: PreCallDialog.
 */
export function usePreCallPreview(
  isOn: boolean,
  deviceId: string | undefined
): {
  stream: MediaStream | null
  isRefused: boolean
  release: () => void
  resume: () => void
} {
  const [stream, setStream] = useState<MediaStream | null>(null)
  const [isRefused, setIsRefused] = useState(false)
  const [isReleased, setIsReleased] = useState(false)
  const live = useRef<MediaStream | null>(null)
  const isWanted = isOn && !isReleased && !isRefused
  useEffect(() => {
    if (!isWanted) return
    let isCancelled = false
    void navigator.mediaDevices
      .getUserMedia({
        video: deviceId ? { deviceId: { exact: deviceId } } : true
      })
      .then(opened => {
        // The screen went (or changed camera) before the browser answered
        if (isCancelled) {
          opened.getTracks().forEach(track => {
            track.stop()
          })
          return undefined
        }
        live.current = opened
        setStream(opened)
        return undefined
      })
      .catch(() => {
        if (!isCancelled) setIsRefused(true)
      })
    return () => {
      isCancelled = true
      live.current?.getTracks().forEach(track => {
        track.stop()
      })
      live.current = null
      setStream(null)
    }
  }, [isWanted, deviceId])
  return {
    stream: isWanted ? stream : null,
    isRefused,
    release: () => {
      // Out now, not at the next render: the call opens the camera next
      live.current?.getTracks().forEach(track => {
        track.stop()
      })
      setIsReleased(true)
    },
    resume: () => {
      setIsReleased(false)
    }
  }
}
