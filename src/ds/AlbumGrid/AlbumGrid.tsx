import { type ReactElement, type ReactNode } from 'react'

import { Box } from '@linagora/twake-mui'

import { CAN_HOVER } from '@/ds/hover'
import { useMenuAtPointer } from '@/ds/menuAtPointer'

const ALBUM_TILE = 158
const GAP = 4
const SHOWN = { opacity: 1, pointerEvents: 'auto' } as const
export const TILE_MORE = '.album-tile-menu [aria-haspopup="menu"]'
export const TILE = '[data-testid="album-tile"]'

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
  anchorId: string
  isWide: boolean
  isHighlighted: boolean
  image: ReactNode
  menu?: ReactNode
  reactions?: ReactNode
  footer?: ReactNode
}): ReactElement {
  const menuAtPointer = useMenuAtPointer(tile =>
    tile.querySelector<HTMLElement>(TILE_MORE)
  )
  return (
    <Box
      id={anchorId}
      data-testid="album-tile"
      {...menuAtPointer}
      sx={{
        position: 'relative',
        display: 'grid',
        gridTemplateColumns: 'minmax(0, 1fr)',
        '& > *': { gridArea: '1 / 1' },
        gridColumn: isWide ? 'span 2' : undefined,
        borderRadius: 2,
        outline: isHighlighted ? 2 : 0,
        outlineColor: 'primary.main',
        '& .album-tile-menu': { opacity: 0, pointerEvents: 'none' },
        '&:has(:focus-visible) .album-tile-menu': SHOWN,
        [CAN_HOVER]: {
          '&:hover .album-tile-menu': SHOWN,
          '&:hover': { zIndex: 2 }
        }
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
            zIndex: 1,
            display: 'flex',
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
            '& > * > span': {
              display: 'inline-flex',
              alignItems: 'center',
              height: 24,
              px: 0.75,
              borderRadius: '12px',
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
