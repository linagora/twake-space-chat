// Local design system: the media of a room, square tiles edge to edge, three
// a row (Contact info mockup, Dxxx). A press opens the message of the media.
// Candidate for twake-ui.
import { type ReactElement, type ReactNode } from 'react'

import { Box, ButtonBase } from '@linagora/twake-mui'

import { PlayArrow } from '../icons'

export function MediaGrid({
  children,
  'data-testid': testId
}: {
  children: ReactNode
  'data-testid'?: string
}): ReactElement {
  return (
    <Box
      component="ul"
      data-testid={testId}
      sx={{
        display: 'grid',
        gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
        m: 0,
        p: 0,
        listStyle: 'none'
      }}
    >
      {children}
    </Box>
  )
}

export function MediaTile({
  label,
  src,
  isVideo = false,
  onClick
}: {
  /** The name of the file: what a screen reader says of the tile. */
  label: string
  /** Null while loading, or for what has no picture. */
  src: string | null
  isVideo?: boolean
  onClick: () => void
}): ReactElement {
  return (
    <Box component="li" sx={{ aspectRatio: '1 / 1' }}>
      <ButtonBase
        aria-label={label}
        data-testid="media-tile"
        onClick={onClick}
        sx={{
          width: '100%',
          height: '100%',
          overflow: 'hidden',
          backgroundColor: 'action.hover',
          color: 'text.secondary',
          '&.Mui-focusVisible': { outline: 2, outlineOffset: -2 }
        }}
      >
        {isVideo ? (
          <Box component={PlayArrow} sx={{ width: 32, fill: 'currentColor' }} />
        ) : src ? (
          <Box
            component="img"
            src={src}
            alt=""
            sx={{ width: '100%', height: '100%', objectFit: 'cover' }}
          />
        ) : null}
      </ButtonBase>
    </Box>
  )
}
