// Local design system: the camera of the user as a mirror, before a call.
import { useEffect, useRef, type ReactElement } from 'react'

import { Box } from '@linagora/twake-mui'

/**
 * Shows `stream` in a muted video, mirrored as in every call app; nothing
 * without a stream. `srcObject` is a property, not an attribute, so an Effect
 * sets it as the stream changes. Used by: PreCallDialog.
 */
export function CameraPreview({
  stream
}: {
  stream: MediaStream | null
}): ReactElement | null {
  const ref = useRef<HTMLVideoElement>(null)
  useEffect(() => {
    if (ref.current) ref.current.srcObject = stream
  }, [stream])
  if (!stream) return null
  return (
    <Box
      component="video"
      ref={ref}
      autoPlay
      muted
      playsInline
      sx={{ width: '100%', borderRadius: 2, transform: 'scaleX(-1)' }}
    />
  )
}
