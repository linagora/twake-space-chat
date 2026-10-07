// Local design system: the image the user is sending, shown at once at the
// end of the timeline from the file itself, under a ring of its upload,
// until the message arrives. Candidate for twake-ui.
import { type ReactElement } from 'react'

import { Box, CircularProgress } from '@linagora/twake-mui'

export interface OutgoingImageProps {
  /** An object URL of the file. */
  src: string
  /** « Sending the file… ». */
  label: string
  /** 0 to 100 of the file going up, null before the first byte. */
  progress: number | null
}

export function OutgoingImage({
  src,
  label,
  progress
}: OutgoingImageProps): ReactElement {
  return (
    <Box
      data-testid="outgoing-image"
      sx={{ display: 'flex', justifyContent: 'flex-end', px: 2, py: 0.5 }}
    >
      <Box
        sx={{
          position: 'relative',
          width: 240,
          maxWidth: '70%',
          borderRadius: 2,
          overflow: 'hidden'
        }}
      >
        <Box
          component="img"
          src={src}
          alt=""
          sx={{ display: 'block', width: '100%', opacity: 0.6 }}
        />
        <CircularProgress
          variant={progress === null ? 'indeterminate' : 'determinate'}
          value={progress ?? undefined}
          aria-label={label}
          sx={{
            position: 'absolute',
            top: '50%',
            left: '50%',
            translate: '-50% -50%'
          }}
        />
      </Box>
    </Box>
  )
}
