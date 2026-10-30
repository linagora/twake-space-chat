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
}

const WIDTH = 320
/** The picture is a small square beside the text, as in the Links tab (Dxxx). */
const THUMBNAIL = 56

/** At most `lines` lines, then « … ». */
const clamp = (lines: number) =>
  ({
    display: '-webkit-box',
    WebkitLineClamp: lines,
    WebkitBoxOrient: 'vertical',
    overflow: 'hidden',
    overflowWrap: 'anywhere'
  }) as const

export function LinkPreviewCard({
  href,
  title,
  description,
  siteName,
  imageSrc,
  hasImage = false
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
        // Text, then the picture beside it: a few lines, never a poster (Dxxx)
        display: 'flex',
        alignItems: 'flex-start',
        gap: 1.5,
        p: 1.5,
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
      <Box sx={{ flex: 1, minWidth: 0, display: 'grid', gap: 0.25 }}>
        <Typography variant="caption" color="text.secondary" noWrap>
          {siteName ?? host}
        </Typography>
        <Typography
          variant="subtitle2"
          component="div"
          data-testid="link-preview-title"
          sx={{ fontWeight: 600, ...clamp(2) }}
        >
          {title ?? host}
        </Typography>
        {description ? (
          <Typography
            variant="caption"
            component="div"
            color="text.secondary"
            data-testid="link-preview-description"
            sx={clamp(2)}
          >
            {description}
          </Typography>
        ) : null}
      </Box>
      {imageSrc || hasImage ? (
        <Box
          data-testid="link-preview-thumbnail"
          sx={{
            position: 'relative',
            flexShrink: 0,
            width: THUMBNAIL,
            height: THUMBNAIL,
            overflow: 'hidden',
            borderRadius: '8px',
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
    </Box>
  )
}
