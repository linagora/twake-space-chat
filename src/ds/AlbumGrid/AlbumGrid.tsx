// Local design system: images sent together, as a grid of square tiles in
// one bubble (D89). Two columns; the last of an odd count takes both. Each
// tile holds its image, a menu shown on hover and keyboard focus, and what
// goes under it. Candidate for twake-ui.
import { type ReactElement, type ReactNode } from 'react'

import { Box } from '@linagora/twake-mui'

/** The side of a square tile, in pixels: two make the width of an image. */
export const ALBUM_TILE = 158
const GAP = 4

/** The size of the image of a tile. */
export function albumTileSize(isWide: boolean): {
  width: number
  height: number
} {
  return {
    width: isWide ? ALBUM_TILE * 2 + GAP : ALBUM_TILE,
    height: ALBUM_TILE
  }
}

export function AlbumGrid({ children }: { children: ReactNode }): ReactElement {
  return (
    <Box
      sx={{
        display: 'grid',
        gridTemplateColumns: `repeat(2, ${String(ALBUM_TILE)}px)`,
        gap: `${String(GAP)}px`,
        maxWidth: '100%'
      }}
    >
      {children}
    </Box>
  )
}

export function AlbumTile({
  anchorId,
  isWide,
  isHighlighted,
  image,
  menu,
  footer
}: {
  /** The id a link to the message scrolls to. */
  anchorId: string
  isWide: boolean
  isHighlighted: boolean
  image: ReactNode
  menu?: ReactNode
  footer?: ReactNode
}): ReactElement {
  return (
    <Box
      id={anchorId}
      data-testid="album-tile"
      sx={{
        position: 'relative',
        gridColumn: isWide ? 'span 2' : undefined,
        borderRadius: 2,
        outline: isHighlighted ? 2 : 0,
        outlineColor: 'primary.main',
        '& .album-tile-menu': { opacity: 0 },
        '&:hover .album-tile-menu, &:focus-within .album-tile-menu': {
          opacity: 1
        }
      }}
    >
      {image}
      {menu ? (
        <Box
          className="album-tile-menu"
          sx={{
            position: 'absolute',
            top: 8,
            right: 4,
            borderRadius: '50%',
            backgroundColor: 'background.paper'
          }}
        >
          {menu}
        </Box>
      ) : null}
      {footer}
    </Box>
  )
}
