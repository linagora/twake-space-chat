// Local design system: images sent together, as a grid of square tiles in
// one bubble (D89). Two columns; the last of an odd count takes both. Each
// tile holds its image, a menu shown on hover and keyboard focus, and its
// reactions over the foot of the image, so that every row keeps its height.
// Candidate for twake-ui.
import { type ReactElement, type ReactNode } from 'react'

import { Box } from '@linagora/twake-mui'

import { CAN_HOVER, CANNOT_HOVER } from '@/ds/hover'

/** The side of a square tile, in pixels: two make the width of an image. */
const ALBUM_TILE = 158
const GAP = 4
/** The menu of a tile on hover, focus, or always on a touch screen. */
const SHOWN = { opacity: 1, pointerEvents: 'auto' } as const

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
        // Two tiles at most, shrinking with a narrow bubble (390 px phone)
        gridTemplateColumns: `repeat(2, minmax(0, ${String(ALBUM_TILE)}px))`,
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
  reactions,
  footer
}: {
  /** The id a link to the message scrolls to. */
  anchorId: string
  isWide: boolean
  isHighlighted: boolean
  image: ReactNode
  menu?: ReactNode
  /** Over the foot of the image, on a plate readable over any picture. */
  reactions?: ReactNode
  /** Out of the flow: a dialog, as the viewer. */
  footer?: ReactNode
}): ReactElement {
  return (
    <Box
      id={anchorId}
      data-testid="album-tile"
      // A right click on the image opens the menu of its « … » under the
      // pointer, as on a message (D171): the album has no toolbar of its own.
      // An event from a portal (the viewer of the footer) keeps the browser menu
      onContextMenu={event => {
        if (
          event.defaultPrevented ||
          !event.currentTarget.contains(event.target as Node) ||
          getSelection()?.toString()
        )
          return
        const more = event.currentTarget.querySelector<HTMLElement>(
          '.album-tile-menu [aria-haspopup="menu"]'
        )
        if (!more) return
        event.preventDefault()
        more.dispatchEvent(
          new MouseEvent('contextmenu', {
            bubbles: true,
            clientX: event.clientX,
            clientY: event.clientY
          })
        )
      }}
      sx={{
        // The image and its menu share the one cell of the tile, the menu
        // not positioned: the tile is the box its hover row is placed
        // against, and that row holds the inner edge of the tile (D622)
        position: 'relative',
        display: 'grid',
        // One track as wide as the tile, never widened by the image: the
        // image (max-width 100%, its aspect ratio kept) shrinks with it
        gridTemplateColumns: 'minmax(0, 1fr)',
        '& > *': { gridArea: '1 / 1' },
        gridColumn: isWide ? 'span 2' : undefined,
        borderRadius: 2,
        outline: isHighlighted ? 2 : 0,
        outlineColor: 'primary.main',
        // Hidden, the menu takes no pointer: the row of the next tile, spread
        // over this one, would catch its clicks. Still reached by Tab, which
        // shows it: keyboard focus only, as a clicked reaction keeps the focus
        // and would leave its row shown under the pointer on the next tile
        '& .album-tile-menu': { opacity: 0, pointerEvents: 'none' },
        '&:has(:focus-visible) .album-tile-menu': SHOWN,
        // Not on a touch screen: the first tap would only show it (iOS), and
        // Safari does not focus a tapped button: always shown there
        [CAN_HOVER]: {
          '&:hover .album-tile-menu': SHOWN,
          // Above the row of a neighbour with keyboard focus, which is at 1
          // among the tiles: on a tie the later tile would win
          '&:hover': { zIndex: 2 }
        },
        [CANNOT_HOVER]: { '& .album-tile-menu': SHOWN }
      }}
    >
      {image}
      {menu ? (
        <Box
          className="album-tile-menu"
          sx={{
            justifySelf: 'end',
            alignSelf: 'start',
            m: 0.5,
            // Over the image, which is positioned: a grid item takes a
            // z-index without being positioned itself
            zIndex: 1,
            display: 'flex',
            // A pill, as the hover row: a percentage draws an ellipse
            borderRadius: '20px',
            backgroundColor: 'background.paper'
          }}
        >
          {menu}
        </Box>
      ) : null}
      {reactions ? (
        <Box
          sx={{
            position: 'absolute',
            left: 4,
            right: 4,
            bottom: 4,
            display: 'flex',
            '& > *': {
              borderRadius: 2,
              px: 0.5,
              backgroundColor: 'background.paper'
            }
          }}
        >
          {reactions}
        </Box>
      ) : null}
      {footer}
    </Box>
  )
}
