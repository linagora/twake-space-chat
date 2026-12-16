// Local design system: the images and videos the user is sending together,
// shown at once at the end of the timeline as the one album they become (D89):
// a grid of tiles drawn from the files themselves, each under the ring of its
// own upload with a button to stop it, and the caption under the grid. A tile
// that failed offers to try again or to drop it (D322). Candidate for twake-ui.
import { type ReactElement } from 'react'

import { Cross, Icon } from '@linagora/twake-icons'
import { Box, Button, Typography } from '@linagora/twake-mui'

import { AlbumGrid, albumTileSize } from '../AlbumGrid/AlbumGrid'
import { IconAction } from '../IconAction/IconAction'
import { flatContentEdge, ROW_PADDING_PX } from '../MessageBubble/FlatRow'
import { AVATAR_SIZE } from '../MessageBubble/MessageBubble'
import {
  ON_PICTURE,
  ProgressRing
} from '../OutgoingAttachment/OutgoingAttachment'
import { PlayArrow } from '../icons'

export interface OutgoingAlbumTile {
  id: string
  kind: 'image' | 'video'
  /** An object URL of the file. */
  src: string | null
  name: string
  /** 0 to 100 of the file going up, null before the first byte. */
  progress: number | null
  /** Up already: no ring. */
  isUploaded: boolean
  isFailed: boolean
}

export interface OutgoingAlbumProps {
  tiles: readonly OutgoingAlbumTile[]
  /** The text under the grid; empty for none. */
  caption: string
  labels: {
    /** « Sending the file… ». */
    sending: string
    cancel: string
    /** « Not sent. ». */
    failed: string
    retry: string
    discard: string
  }
  onCancel: (id: string) => void
  onRetry: (id: string) => void
  onDiscard: (id: string) => void
  /** « All on the left »: stands at the left edge of a flat row's content. */
  isStart?: boolean
}

function Tile({
  tile,
  isWide,
  labels,
  onCancel,
  onRetry,
  onDiscard
}: {
  tile: OutgoingAlbumTile
  isWide: boolean
} & Pick<
  OutgoingAlbumProps,
  'labels' | 'onCancel' | 'onRetry' | 'onDiscard'
>): ReactElement {
  const isUploading = !tile.isUploaded && !tile.isFailed
  return (
    <Box
      data-testid="outgoing-album-tile"
      data-kind={tile.kind}
      sx={{
        position: 'relative',
        gridColumn: isWide ? 'span 2' : undefined,
        height: albumTileSize(isWide).height,
        borderRadius: 2,
        overflow: 'hidden',
        bgcolor: 'action.hover'
      }}
    >
      {tile.src ? (
        <Box
          component={tile.kind === 'video' ? 'video' : 'img'}
          src={tile.src}
          // The first frame of a video, muted and never played here
          {...(tile.kind === 'video'
            ? { muted: true, playsInline: true, preload: 'metadata' }
            : { alt: tile.name })}
          sx={{
            display: 'block',
            width: '100%',
            height: '100%',
            objectFit: 'cover',
            opacity: isUploading ? 0.6 : 1
          }}
        />
      ) : null}
      {tile.kind === 'video' ? (
        <Box
          component={PlayArrow}
          sx={{
            position: 'absolute',
            insetInlineStart: 8,
            bottom: 8,
            width: 28,
            fill: theme => theme.vars.palette.common.white,
            filter: 'drop-shadow(0 0 4px rgba(0, 0, 0, 0.6))'
          }}
        />
      ) : null}
      {isUploading ? (
        <>
          <Box
            sx={{
              position: 'absolute',
              inset: 0,
              display: 'grid',
              placeItems: 'center',
              color: 'common.white',
              '& .MuiTypography-root': {
                color: 'common.white',
                textShadow: '0 0 4px rgba(0, 0, 0, 0.8)'
              }
            }}
          >
            <ProgressRing
              progress={tile.progress}
              label={labels.sending}
              size={56}
            />
          </Box>
          <Box sx={{ position: 'absolute', top: 4, insetInlineEnd: 4 }}>
            <IconAction
              label={labels.cancel}
              size="small"
              data-testid="outgoing-cancel"
              sx={ON_PICTURE}
              onClick={() => {
                onCancel(tile.id)
              }}
            >
              <Icon icon={Cross} />
            </IconAction>
          </Box>
        </>
      ) : null}
      {tile.isFailed ? (
        <Box
          data-testid="outgoing-failed"
          sx={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            bgcolor: 'rgba(0, 0, 0, 0.5)'
          }}
        >
          <Typography
            variant="caption"
            role="alert"
            sx={{ color: 'common.white' }}
          >
            {labels.failed}
          </Typography>
          <Button
            size="small"
            color="inherit"
            sx={{ color: 'common.white' }}
            data-testid="outgoing-retry"
            onClick={() => {
              onRetry(tile.id)
            }}
          >
            {labels.retry}
          </Button>
          <Button
            size="small"
            color="inherit"
            sx={{ color: 'common.white' }}
            data-testid="outgoing-discard"
            onClick={() => {
              onDiscard(tile.id)
            }}
          >
            {labels.discard}
          </Button>
        </Box>
      ) : null}
    </Box>
  )
}

export function OutgoingAlbum({
  tiles,
  caption,
  isStart = false,
  ...tileProps
}: OutgoingAlbumProps): ReactElement {
  return (
    <Box
      data-testid="outgoing-album"
      sx={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: isStart ? 'flex-start' : 'flex-end',
        // px, not spacing units: the spec reads a computed length
        px: `${String(ROW_PADDING_PX)}px`,
        ...(isStart ? { pl: `${String(flatContentEdge(AVATAR_SIZE))}px` } : {}),
        py: 0.5
      }}
    >
      <Box
        sx={{
          maxWidth: '100%',
          p: 0.5,
          borderRadius: 2.5,
          bgcolor: 'action.hover'
        }}
      >
        <AlbumGrid>
          {tiles.map((tile, index) => (
            <Tile
              key={tile.id}
              tile={tile}
              isWide={index === tiles.length - 1 && tiles.length % 2 === 1}
              {...tileProps}
            />
          ))}
        </AlbumGrid>
        {caption ? (
          <Typography variant="body2" sx={{ px: 0.5, pt: 0.5 }}>
            {caption}
          </Typography>
        ) : null}
      </Box>
    </Box>
  )
}
