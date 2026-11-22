import { useEffect, useRef, useState, type RefObject } from 'react'

import { type ChatApp } from '@/app/createChatApp'
import { type CameraPreviewHandle } from '@/application/ports/CallMedia'

import { useChatApp } from '../chatAppContext'

/** Plays the camera in a video element and returns what stops playing it. */
type Attach = (element: HTMLMediaElement) => () => void

/**
 * Asks the media of the calls for the camera and hands it to `onOpened`; a
 * refusal (null, no call controls, a failure) goes to `onRefused`. A camera
 * that comes once `signal` is aborted is put out at once: nobody is left to
 * close it.
 */
async function openPreview(
  app: ChatApp,
  deviceId: string | undefined,
  signal: AbortSignal,
  onOpened: (opened: CameraPreviewHandle) => void,
  onRefused: () => void
): Promise<void> {
  const media = app.calls.callControls?.media
  const opened =
    (await media?.openCameraPreview(deviceId).catch(() => null)) ?? null
  if (signal.aborted) opened?.close()
  else if (opened) onOpened(opened)
  else onRefused()
}

/** Closes the camera that is open, if any. */
function putOut(live: RefObject<CameraPreviewHandle | null>): void {
  live.current?.close()
  live.current = null
}

/**
 * The camera of the screen before a call, for the preview only. It asks the
 * media of the calls for it (`openCameraPreview`, never `getUserMedia`: the
 * media puts the background effect on it, D715) while `isOn` and not
 * released, and closes it when that stops, the camera changes or the screen
 * goes, also when the answer comes after. `attach` plays it in a video
 * element; null while there is nothing to show. No call controls, a refusal
 * of the browser or a failure is `isRefused`: the screen turns the switch off
 * and says why. `release` puts the camera out at once, before the call opens
 * its own; `resume` brings the preview back if the join failed.
 *
 * Why an Effect: it synchronises with the camera of the browser, an external
 * thing, and must clean up (https://react.dev/learn/you-might-not-need-an-effect).
 * Used by: PreCallDialog.
 */
export function usePreCallPreview(
  isOn: boolean,
  deviceId: string | undefined
): {
  attach: Attach | null
  isRefused: boolean
  release: () => void
  resume: () => void
} {
  // The app of the context is stable: the Effect depends on it, never on an
  // object made at each render, which would reopen the camera in a loop
  const { app } = useChatApp()
  const hasMedia = Boolean(app.calls.callControls)
  const [attach, setAttach] = useState<Attach | null>(null)
  const [hasFailed, setHasFailed] = useState(false)
  const [isReleased, setIsReleased] = useState(false)
  // Counts the `resume`: a join that fails at once releases and resumes in
  // one render, `isWanted` never moves, and the camera must open again
  const [resumed, setResumed] = useState(0)
  const live = useRef<CameraPreviewHandle | null>(null)
  const isRefused = hasFailed || !hasMedia
  const isWanted = isOn && !isReleased && !isRefused
  useEffect(() => {
    if (!isWanted) return
    // The screen may go (or change camera) before the browser answers
    const abort = new AbortController()
    void openPreview(
      app,
      deviceId,
      abort.signal,
      opened => {
        live.current = opened
        // One function per camera, so the video is attached once; in a
        // function, as a setter would call a bare one
        setAttach(() => (element: HTMLMediaElement) => opened.attach(element))
      },
      () => {
        setHasFailed(true)
      }
    )
    return () => {
      abort.abort()
      putOut(live)
      setAttach(null)
    }
  }, [isWanted, deviceId, app, resumed])
  return {
    attach: isWanted ? attach : null,
    isRefused,
    release: () => {
      // Out now, not at the next render: the call opens the camera next
      putOut(live)
      setIsReleased(true)
    },
    resume: () => {
      setIsReleased(false)
      setResumed(count => count + 1)
    }
  }
}
