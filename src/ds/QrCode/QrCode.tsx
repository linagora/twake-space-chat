// Local design system: a QR code drawn from bytes, for another device to
// scan. Always dark on white, whatever the theme: a scanner reads it, not
// the user. Candidate for twake-ui.
import { useEffect, useState, type ReactElement } from 'react'

import { Box, Skeleton } from '@linagora/twake-mui'

import { qrModules, type QrModules } from './qrModules'

const SIZE_PX = 220
const QUIET_ZONE = 2

export function QrCode({
  data,
  label
}: {
  data: Uint8Array
  label: string
}): ReactElement {
  const [modules, setModules] = useState<QrModules | null>(null)

  useEffect(() => {
    let isCurrent = true
    void qrModules(data).then(drawn => {
      if (isCurrent) setModules(drawn)
      return drawn
    })
    return () => {
      isCurrent = false
    }
  }, [data])

  if (!modules) {
    return (
      <Skeleton
        variant="rectangular"
        width={SIZE_PX}
        height={SIZE_PX}
        sx={{ mx: 'auto' }}
      />
    )
  }
  const extent = modules.size + 2 * QUIET_ZONE
  return (
    <Box
      component="svg"
      role="img"
      aria-label={label}
      data-testid="verification-qr"
      // The bytes, for a test to scan what the screen shows
      data-qr={btoa(String.fromCharCode(...data))}
      viewBox={`${String(-QUIET_ZONE)} ${String(-QUIET_ZONE)} ${String(extent)} ${String(extent)}`}
      shapeRendering="crispEdges"
      sx={{
        display: 'block',
        mx: 'auto',
        width: SIZE_PX,
        height: SIZE_PX,
        bgcolor: '#fff',
        borderRadius: 1
      }}
    >
      <path d={modules.path} fill="#000" />
    </Box>
  )
}
