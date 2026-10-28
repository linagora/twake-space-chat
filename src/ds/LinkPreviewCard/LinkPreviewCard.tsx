// Local design system: what a web page is, shown under the message that
// links it: its picture, title, description and site. Candidate for
// twake-ui.
import { useState, type ReactElement } from 'react'

import { Box, Skeleton, Typography } from '@linagora/twake-mui'

export interface LinkPreviewCardProps {
  href: string
  title: string | null
  description: string | null
  siteName: string | null
  /** The picture of the page, as a URL an <img> can show; null while it loads. */
  imageSrc: string | null
  /** The page has a picture, which may still be loading. */
  hasImage?: boolean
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
  hasImage = false,
  imageWidth,
  imageHeight
}: LinkPreviewCardProps): ReactElement {
  const [isLoaded, setIsLoaded] = useState(false)
  // The host, always: the page may say nothing of itself
  const host = (() => {
    try {
      return new URL(href).host
    } catch {
      return href
    }
  })()
  return (
    // The whole card opens the page, as the link above it
    <Box
      component="a"
      href={href}
      target="_blank"
      rel="noreferrer noopener"
      data-testid="link-preview"
      sx={theme => ({
        display: 'block',
        color: 'inherit',
        textDecoration: 'none',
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
      {imageSrc || hasImage ? (
        <Box
          sx={{
            position: 'relative',
            width: '100%',
            // Its own shape (Open Graph's 1.91:1 when unsaid), never taller
            // than IMAGE_MAX_HEIGHT
            aspectRatio:
              imageWidth && imageHeight
                ? `${String(imageWidth)} / ${String(imageHeight)}`
                : '1.91 / 1',
            maxHeight: IMAGE_MAX_HEIGHT,
            backgroundColor: 'action.hover'
          }}
        >
          {imageSrc ? (
            <Box
              component="img"
              src={imageSrc}
              // Decorative: the title says what the page is
              alt=""
              data-testid="link-preview-image"
              onLoad={() => {
                setIsLoaded(true)
              }}
              sx={{
                display: 'block',
                width: '100%',
                height: '100%',
                objectFit: 'cover'
              }}
            />
          ) : null}
          {isLoaded ? null : (
            <Skeleton
              variant="rectangular"
              animation="wave"
              data-testid="link-preview-shimmer"
              width="100%"
              height="100%"
              sx={{ position: 'absolute', inset: 0 }}
            />
          )}
        </Box>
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
