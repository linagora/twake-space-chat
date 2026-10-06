// Local design system: the camera, read for a QR code a few times a second
// (`readQrCode`). Candidate for twake-ui.
import { useEffect, useRef, type ReactElement } from 'react'

import { Box, useTheme } from '@linagora/twake-mui'

import { readQrCode } from './readQrCode'

const SIZE_PX = 220
const SCAN_EVERY_MS = 250

export function CameraScanner({
  label,
  onCode,
  onError
}: {
  label: string
  /** The bytes of the first code read; the camera stops. */
  onCode: (code: Uint8Array) => void
  /** No camera, or the user refused it. */
  onError: () => void
}): ReactElement {
  const theme = useTheme()
  const videoRef = useRef<HTMLVideoElement>(null)
  // The callbacks of the last render, so that the camera is opened once
  const callbacks = useRef({ onCode, onError })
  callbacks.current = { onCode, onError }

  useEffect(() => {
    const video = videoRef.current
    if (!video) return undefined
    let isCurrent = true
    let stream: MediaStream | null = null
    let timer: ReturnType<typeof setInterval> | undefined
    const stop = (): void => {
      clearInterval(timer)
      stream?.getTracks().forEach(track => {
        track.stop()
      })
    }
    const run = async (): Promise<void> => {
      stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' }
      })
      if (!isCurrent) {
        stop()
        return
      }
      video.srcObject = stream
      await video.play()
      const canvas = document.createElement('canvas')
      const context = canvas.getContext('2d', { willReadFrequently: true })
      if (!context) throw new Error('No canvas')
      let isReading = false
      timer = setInterval(() => {
        if (video.videoWidth === 0 || isReading) return
        isReading = true
        canvas.width = video.videoWidth
        canvas.height = video.videoHeight
        context.drawImage(video, 0, 0)
        const image = context.getImageData(0, 0, canvas.width, canvas.height)
        readQrCode(image.data, image.width, image.height)
          .then(code => {
            if (code && isCurrent) {
              stop()
              callbacks.current.onCode(code)
            }
            return code
          })
          .finally(() => {
            isReading = false
          })
          .catch(() => null)
      }, SCAN_EVERY_MS)
    }
    run().catch(() => {
      if (isCurrent) callbacks.current.onError()
    })
    return () => {
      isCurrent = false
      stop()
    }
  }, [])

  return (
    <Box
      component="video"
      ref={videoRef}
      aria-label={label}
      data-testid="camera-scanner"
      muted
      playsInline
      sx={{
        display: 'block',
        mx: 'auto',
        width: SIZE_PX,
        height: SIZE_PX,
        objectFit: 'cover',
        borderRadius: 1,
        bgcolor: theme.vars.palette.action.hover
      }}
    />
  )
}
