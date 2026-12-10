// Local design system: the files waiting to be sent, as fixed-size tiles
// above the text field of the composer. Candidate for twake-ui.
import { useState, type ReactElement } from 'react'

import { Cross, File, Icon } from '@linagora/twake-icons'
import { Box, ButtonBase, Typography } from '@linagora/twake-mui'

import { IconAction } from '@/ds/IconAction/IconAction'
import { FileNameCut } from '@/ds/MiddleCut/MiddleCut'

/** A file picked and not sent yet. */
export type ComposerAttachment = {
  id: string
  name: string
} & (
  | { kind: 'image' | 'video'; src: string }
  /** A local URL of an image or a video; null for any other file. */
  | { kind: 'file'; src: string | null }
)

export interface ComposerAttachments {
  items: readonly ComposerAttachment[]
  /** « Open photo.png ». */
  openLabel: (name: string) => string
  /** « Remove photo.png ». */
  removeLabel: (name: string) => string
  /** The tile of an image or a video was pressed. */
  onOpen: (id: string) => void
  onRemove: (id: string) => void
}

const SIDE = 72

const FILL = {
  width: '100%',
  height: '100%',
  objectFit: 'cover',
  display: 'block'
} as const

/**
 * The row of tiles of the files waiting in the composer. Each tile is a
 * square of the same size: the picture, the first frame of a video, or an
 * icon and the name of any other file. A picture or video opens in the
 * viewer when pressed; the cross takes the file out. Nothing is sent from
 * here: the composer sends the files with its text.
 *
 * Used by: Composer.
 */
export function AttachmentStrip({
  items,
  openLabel,
  removeLabel,
  onOpen,
  onRemove
}: ComposerAttachments): ReactElement {
  return (
    <Box
      data-testid="composer-attachments"
      sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, p: 1, pb: 0 }}
    >
      {items.map(item => (
        <Box
          key={item.id}
          data-testid="composer-attachment"
          sx={{
            position: 'relative',
            width: SIDE,
            height: SIDE,
            flex: 'none',
            overflow: 'hidden',
            borderRadius: 1.5,
            backgroundColor: 'action.hover'
          }}
        >
          <Content item={item} openLabel={openLabel} onOpen={onOpen} />
          <IconAction
            size="small"
            data-testid="composer-attachment-remove"
            label={removeLabel(item.name)}
            onClick={() => {
              onRemove(item.id)
            }}
            sx={{
              position: 'absolute',
              top: 2,
              right: 2,
              minWidth: 24,
              minHeight: 24,
              p: 0,
              color: 'common.white',
              backgroundColor: 'rgba(0, 0, 0, 0.6)',
              // eslint-disable-next-line no-restricted-syntax -- a tap on this button removes its tile, so no hover is left behind
              '&:hover': { backgroundColor: 'rgba(0, 0, 0, 0.8)' }
            }}
          >
            <Icon icon={Cross} size={14} />
          </IconAction>
        </Box>
      ))}
    </Box>
  )
}

function Content({
  item,
  openLabel,
  onOpen
}: {
  item: ComposerAttachment
  openLabel: (name: string) => string
  onOpen: (id: string) => void
}): ReactElement {
  // A picture the browser cannot decode (a HEIC outside Safari) falls back
  // to the tile of any other file, with no viewer to open
  const [isBroken, setIsBroken] = useState(false)
  const name = (
    <Typography
      variant="caption"
      noWrap
      sx={{ display: 'block', maxWidth: '100%', px: 0.5 }}
    >
      {/* Keeps 5, not 8: in this 72 px tile 8 leave 5 px to the start, no
          ellipsis fits and `IMG_0042.HEIC` reads « I042.HEIC », another name. */}
      <FileNameCut name={item.name} keep={5} />
    </Typography>
  )
  if (item.kind === 'file' || isBroken) {
    return (
      <Box
        sx={{
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 0.5,
          color: 'text.secondary'
        }}
      >
        <Icon icon={File} />
        {name}
      </Box>
    )
  }
  return (
    <ButtonBase
      data-testid="composer-attachment-open"
      aria-label={openLabel(item.name)}
      onClick={() => {
        onOpen(item.id)
      }}
      sx={{ width: '100%', height: '100%', display: 'block' }}
    >
      {item.kind === 'image' ? (
        <Box
          component="img"
          src={item.src}
          alt={item.name}
          onError={() => {
            setIsBroken(true)
          }}
          sx={FILL}
        />
      ) : (
        <Box
          component="video"
          src={item.src}
          muted
          preload="metadata"
          sx={FILL}
        />
      )}
      {/* The name over the foot of the picture, on a dark band */}
      <Box
        sx={{
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: 0,
          color: 'common.white',
          backgroundColor: 'rgba(0, 0, 0, 0.55)'
        }}
      >
        {name}
      </Box>
    </ButtonBase>
  )
}
