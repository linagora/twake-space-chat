import { useState, type ReactElement } from 'react'

import { Box, Skeleton, Typography } from '@linagora/twake-mui'

export interface LinkPreviewCardProps {
  href: string
  title: string | null
  description: string | null
  siteName: string | null
  imageSrc: string | null
  hasImage?: boolean
  imageWidth?: number | null
  imageHeight?: number | null
}

export const THUMBNAIL = 56
const BANNER_MAX_HEIGHT = 120

export function isWidePicture(
  width: number | null | undefined,
  height: number | null | undefined
): boolean {
  return Boolean(width && height && width / height >= 1.5)
}

export function hostOf(href: string): string {
  try {
    return new URL(href).host
  } catch {
    return href
  }
}

export function hostLetter(host: string): string {
  return host
    .replace(/^www\./, '')
    .charAt(0)
    .toUpperCase()
}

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
  const host = hostOf(href)
  return (
    <Box
      component="a"
      href={href}
      target="_blank"
      rel="noreferrer noopener"
      data-testid="link-preview"
      sx={{
        display: 'flex',
        flexDirection: isWide ? 'column-reverse' : 'row',
        alignItems: isWide ? 'stretch' : 'flex-start',
        gap: isWide ? 0 : 1.5,
        p: isWide ? 0 : 1.5,
        color: 'inherit',
        textDecoration: 'none',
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
        <Typography
          variant="caption"
          color="text.secondary"
          noWrap
          data-link-out=""
        >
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
