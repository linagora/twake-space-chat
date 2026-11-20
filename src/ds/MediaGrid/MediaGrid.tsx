// Local design system: the media of a room, square tiles edge to edge, three
// a row (Contact info mockup, D188). A press opens the message of the media.
// Candidate for twake-ui.
import {
  type MouseEventHandler,
  type ReactElement,
  type ReactNode
} from 'react'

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
  onClick,
  onContextMenu
}: {
  /** The name of the file: what a screen reader says of the tile. */
  label: string
  /** Null while loading, or for what has no picture. */
  src: string | null
  isVideo?: boolean
  onClick: () => void
  /**
   * A right click on the tile. The caller takes it (`preventDefault`) to show
   * its own menu: the menu of the browser would save the address of the
   * picture, which it cannot fetch (D759).
   */
  onContextMenu?: MouseEventHandler<HTMLElement>
}): ReactElement {
  return (
    <Box component="li" sx={{ aspectRatio: '1 / 1' }}>
      <ButtonBase
        aria-label={label}
        data-testid="media-tile"
        onClick={onClick}
        onContextMenu={onContextMenu}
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
          <>
            {src ? (
              // Its first frame, muted and never played in the tile
              <Box
                component="video"
                src={src}
                muted
                playsInline
                preload="metadata"
                aria-hidden
                sx={{
                  position: 'absolute',
                  inset: 0,
                  width: '100%',
                  height: '100%',
                  objectFit: 'cover'
                }}
              />
            ) : null}
            <Box
              component={PlayArrow}
              sx={{
                position: 'relative',
                width: 32,
                fill: theme =>
                  src ? theme.vars.palette.common.white : 'currentColor',
                filter: src ? 'drop-shadow(0 0 4px rgba(0, 0, 0, 0.6))' : 'none'
              }}
            />
          </>
        ) : src ? (
          <Box
            component="img"
            loading="lazy"
            decoding="async"
            src={src}
            alt=""
            sx={{ width: '100%', height: '100%', objectFit: 'cover' }}
          />
        ) : null}
      </ButtonBase>
    </Box>
  )
}
