// Local design system: what a web page is, shown over its link before the
// user follows it: its picture, title, description and site. Candidate for
// twake-ui.
import { type ReactElement } from 'react'

import { Box, Skeleton, Typography } from '@linagora/twake-mui'

export interface LinkPreviewCardProps {
  href: string
  title: string | null
  description: string | null
  siteName: string | null
  /** The picture of the page, as a URL an <img> can show. */
  imageSrc: string | null
  isLoading: boolean
}

const WIDTH = 320

export function LinkPreviewCard({
  href,
  title,
  description,
  siteName,
  imageSrc,
  isLoading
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
        maxWidth: 'calc(100vw - 32px)',
        overflow: 'hidden',
        borderRadius: '12px',
        border: 1,
        borderColor: 'divider',
        backgroundColor: theme.vars.palette.background.paper,
        boxShadow: theme.vars.shadows[8]
      })}
    >
      {imageSrc ? (
        <Box
          component="img"
          src={imageSrc}
          // Decorative: the title says what the page is
          alt=""
          sx={{
            display: 'block',
            width: '100%',
            aspectRatio: '1.91 / 1',
            objectFit: 'cover',
            backgroundColor: 'action.hover'
          }}
        />
      ) : null}
      <Box sx={{ p: 1.5, display: 'grid', gap: 0.5 }}>
        <Typography variant="caption" color="text.secondary" noWrap>
          {siteName ?? host}
        </Typography>
        {isLoading ? (
          <>
            <Skeleton variant="text" width="80%" />
            <Skeleton variant="text" width="100%" />
          </>
        ) : (
          <>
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
          </>
        )}
      </Box>
    </Box>
  )
}
