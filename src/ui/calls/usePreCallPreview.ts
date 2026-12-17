import { useEffect, useRef, useState, type RefObject } from 'react'

import { type ChatApp } from '@/app/createChatApp'
import { type CameraPreviewHandle } from '@/application/ports/CallMedia'

import { useChatApp } from '../chatAppContext'

type Attach = (element: HTMLMediaElement) => () => void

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

function putOut(live: RefObject<CameraPreviewHandle | null>): void {
  live.current?.close()
  live.current = null
}

export function usePreCallPreview(
  isOn: boolean,
  deviceId: string | undefined
): {
  attach: Attach | null
  isRefused: boolean
  release: () => void
  resume: () => void
} {
  const { app } = useChatApp()
  const hasMedia = Boolean(app.calls.callControls)
  const [attach, setAttach] = useState<Attach | null>(null)
  const [hasFailed, setHasFailed] = useState(false)
  const [isReleased, setIsReleased] = useState(false)
  const [resumed, setResumed] = useState(0)
  const live = useRef<CameraPreviewHandle | null>(null)
  const isRefused = hasFailed || !hasMedia
  const isWanted = isOn && !isReleased && !isRefused
  useEffect(() => {
    if (!isWanted) return
    const abort = new AbortController()
    void openPreview(
      app,
      deviceId,
      abort.signal,
      opened => {
        live.current = opened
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
      putOut(live)
      setIsReleased(true)
    },
    resume: () => {
      setIsReleased(false)
      setResumed(count => count + 1)
    }
  }
}
