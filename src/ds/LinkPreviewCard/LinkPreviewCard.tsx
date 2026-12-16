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
  /** Its size, when the page says it: a wide picture goes on top. */
  imageWidth?: number | null
  imageHeight?: number | null
}

/** A small or square picture: a square beside the text, as the Links tab. */
export const THUMBNAIL = 56
/** A wide picture on top, cut to this height (D508). */
const BANNER_MAX_HEIGHT = 120

/**
 * A wide picture (a banner, Open Graph's 1.91:1) goes on top of the card,
 * any other beside the text, as Slack and WhatsApp choose (D508). Unsaid,
 * it is the small one: the card stays compact.
 */
export function isWidePicture(
  width: number | null | undefined,
  height: number | null | undefined
): boolean {
  return Boolean(width && height && width / height >= 1.5)
}

/** The site of a link, always known even when its page says nothing. */
export function hostOf(href: string): string {
  try {
    return new URL(href).host
  } catch {
    return href
  }
}

/** One capital for a site without a picture: its first letter, no `www.`. */
export function hostLetter(host: string): string {
  return host
    .replace(/^www\./, '')
    .charAt(0)
    .toUpperCase()
}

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
  hasImage = false,
  imageWidth,
  imageHeight
}: LinkPreviewCardProps): ReactElement {
  const [isLoaded, setIsLoaded] = useState(false)
  const isWide = isWidePicture(imageWidth, imageHeight)
  // The host, always: the page may say nothing of itself
  const host = hostOf(href)
  return (
    // The whole card opens the page, as the link above it
    <Box
      component="a"
      href={href}
      target="_blank"
      rel="noreferrer noopener"
      data-testid="link-preview"
      sx={{
        // A few lines and a picture beside them, or a wide one capped on
        // top: never a poster (D508)
        display: 'flex',
        flexDirection: isWide ? 'column-reverse' : 'row',
        alignItems: isWide ? 'stretch' : 'flex-start',
        gap: isWide ? 0 : 1.5,
        p: isWide ? 0 : 1.5,
        color: 'inherit',
        textDecoration: 'none',
        // The frame around it draws the border, the width and the margin
        overflow: 'hidden'
      }}
    >
      <Box
        sx={{
          flex: 1,
          minWidth: 0,
          display: 'grid',
          gap: 0.25,
          p: isWide ? 1.5 : 0
        }}
      >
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
          data-testid={
            isWide ? 'link-preview-banner' : 'link-preview-thumbnail'
          }
          sx={{
            position: 'relative',
            flexShrink: 0,
            overflow: 'hidden',
            backgroundColor: 'action.hover',
            ...(isWide
              ? {
                  width: '100%',
                  aspectRatio: `${String(imageWidth)} / ${String(imageHeight)}`,
                  maxHeight: BANNER_MAX_HEIGHT
                }
              : { width: THUMBNAIL, height: THUMBNAIL, borderRadius: '8px' })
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
