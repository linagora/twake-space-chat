// Local design system: what a web page is, shown under the message that
// links it: its picture, title, description and site. Candidate for
// twake-ui.
import { type ReactElement } from 'react'

import { Box, Typography } from '@linagora/twake-mui'

export interface LinkPreviewCardProps {
  href: string
  title: string | null
  description: string | null
  siteName: string | null
  /** The picture of the page, as a URL an <img> can show. */
  imageSrc: string | null
  /** Its size, when the page says it: the room is kept before it loads. */
  imageWidth?: number | null
  imageHeight?: number | null
}

const WIDTH = 320
/** A tall or square picture is cut to this height, as Slack and Telegram. */
const IMAGE_MAX_HEIGHT = 200

export function LinkPreviewCard({
  href,
  title,
  description,
  siteName,
  imageSrc,
  imageWidth,
  imageHeight
}: LinkPreviewCardProps): ReactElement {
  // The host, always: the page may say nothing of itself
  const host = (() => {
    try {
      return new URL(href).host
    } catch {
      return href
    }
  })()
  return (
    <Box
      data-testid="link-preview"
      sx={theme => ({
        width: WIDTH,
        maxWidth: '100%',
        mt: 1,
        overflow: 'hidden',
        borderRadius: '12px',
        border: 1,
        borderColor: 'divider',
        backgroundColor: theme.vars.palette.background.paper
      })}
    >
      {imageSrc ? (
        <Box
          component="img"
          src={imageSrc}
          // Decorative: the title says what the page is
          alt=""
          data-testid="link-preview-image"
          sx={{
            display: 'block',
            width: '100%',
            // Its own shape (Open Graph's 1.91:1 when unsaid), never taller
            // than IMAGE_MAX_HEIGHT
            aspectRatio:
              imageWidth && imageHeight
                ? `${String(imageWidth)} / ${String(imageHeight)}`
                : '1.91 / 1',
            maxHeight: IMAGE_MAX_HEIGHT,
            objectFit: 'cover',
            backgroundColor: 'action.hover'
          }}
        />
      ) : null}
      <Box sx={{ p: 1.5, display: 'grid', gap: 0.5 }}>
        <Typography variant="caption" color="text.secondary" noWrap>
          {siteName ?? host}
        </Typography>
        <Typography
          variant="subtitle2"
          component="div"
          data-testid="link-preview-title"
          sx={{ fontWeight: 600, overflowWrap: 'anywhere' }}
        >
          {title ?? host}
        </Typography>
        {description ? (
          <Typography
            variant="caption"
            component="div"
            color="text.secondary"
            data-testid="link-preview-description"
            sx={{
              display: '-webkit-box',
              WebkitLineClamp: 3,
              WebkitBoxOrient: 'vertical',
              overflow: 'hidden',
              overflowWrap: 'anywhere'
            }}
          >
            {description}
          </Typography>
        ) : null}
      </Box>
    </Box>
  )
}
