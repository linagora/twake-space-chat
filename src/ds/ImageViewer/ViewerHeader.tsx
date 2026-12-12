import { type ReactElement, type RefObject } from 'react'

import { Cross, Download, Icon } from '@linagora/twake-icons'
import { Box, Typography } from '@linagora/twake-mui'

import { IconAction } from '@/ds/IconAction/IconAction'
import { PictureInPicture } from '@/ds/icons'
import { visuallyHidden } from '@/ds/visuallyHidden'

import { type ImageViewerProps } from './ImageViewer'

export function ViewerHeader({
  isAvatar,
  testId,
  titleId,
  title,
  positionLabel,
  video,
  player,
  downloadLabel,
  onDownload,
  closeLabel,
  onClose
}: Pick<
  ImageViewerProps,
  'title' | 'video' | 'downloadLabel' | 'onDownload' | 'closeLabel' | 'onClose'
> & {
  isAvatar: boolean
  testId: string
  titleId: string
  positionLabel?: string
  player: RefObject<HTMLVideoElement | null>
}): ReactElement {
  return (
    // Clear of the notch and of the rounded corners (D634).
    <Box
      sx={{
        display: 'flex',
        alignItems: 'center',
        gap: 1,
        pt: 'calc(8px + env(safe-area-inset-top, 0px))',
        pr: 'calc(8px + env(safe-area-inset-right, 0px))',
        pb: 1,
        pl: 'calc(16px + env(safe-area-inset-left, 0px))',
        ...(isAvatar && {
          position: 'absolute',
          top: 0,
          right: 0,
          zIndex: 1,
          pointerEvents: 'none',
          '& button': { pointerEvents: 'auto' }
        })
      }}
    >
      <Typography
        id={titleId}
        variant="subtitle1"
        noWrap
        sx={isAvatar ? visuallyHidden : { flex: 1 }}
      >
        {title}
      </Typography>
      {positionLabel !== undefined ? (
        <Typography variant="body2" color="text.secondary">
          {positionLabel}
        </Typography>
      ) : null}
      {video ? <CompactButton video={video} player={player} /> : null}
      {onDownload && downloadLabel ? (
        <IconAction
          label={downloadLabel}
          data-testid="image-viewer-download"
          onClick={onDownload}
        >
          <Icon icon={Download} />
        </IconAction>
      ) : null}
      <IconAction
        label={closeLabel}
        data-testid={`${testId}-close`}
        onClick={onClose}
        sx={
          isAvatar
            ? theme => ({ color: theme.vars.palette.common.white })
            : undefined
        }
      >
        <Icon icon={Cross} />
      </IconAction>
    </Box>
  )
}

/** Hands a video that plays to the corner player (D394). */
function CompactButton({
  video,
  player
}: {
  video: NonNullable<ImageViewerProps['video']>
  player: RefObject<HTMLVideoElement | null>
}): ReactElement | null {
  if (video.unplayableLabel !== null) return null
  return (
    <IconAction
      label={video.compactLabel}
      data-testid="video-viewer-compact"
      onClick={() => {
        if (player.current) video.onCompact(player.current)
      }}
    >
      <Icon icon={PictureInPicture} />
    </IconAction>
  )
}
