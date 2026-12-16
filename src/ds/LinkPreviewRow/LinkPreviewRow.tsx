import { type ReactElement } from 'react'

import { Box, Typography } from '@linagora/twake-mui'

import { hostLetter, hostOf } from '../LinkPreviewCard/LinkPreviewCard'

const PICTURE = 24

/**
 * A web page as one compact line inside a `LinkPreviewFrame`: a small
 * picture (or the first letter of the site), the title on one line, the host
 * at the right. The whole row opens the page.
 *
 * Used by: LinkPreviews.
 */
export function LinkPreviewRow({
  href,
  title,
  imageSrc
}: {
  href: string
  title: string | null
  imageSrc?: string | null
}): ReactElement {
  const host = hostOf(href)
  return (
    <Box
      component="a"
      href={href}
      target="_blank"
      rel="noreferrer noopener"
      data-testid="link-preview-row"
      sx={{
        display: 'flex',
        alignItems: 'center',
        gap: 1.5,
        minHeight: 44,
        px: 1.5,
        color: 'inherit',
        textDecoration: 'none'
      }}
    >
      <Box
        sx={{
          flexShrink: 0,
          width: PICTURE,
          height: PICTURE,
          borderRadius: '6px',
          overflow: 'hidden',
          display: 'grid',
          placeItems: 'center',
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
            sx={{ width: '100%', height: '100%', objectFit: 'cover' }}
          />
        ) : (
          <Typography
            variant="caption"
            color="text.secondary"
            data-testid="link-preview-row-letter"
          >
            {hostLetter(host)}
          </Typography>
        )}
      </Box>
      <Box sx={{ flex: 1, minWidth: 0, py: 0.75 }}>
        <Typography
          variant="body2"
          data-testid="link-preview-title"
          sx={{
            fontWeight: 600,
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis'
          }}
        >
          {title ?? host}
        </Typography>
        <Typography variant="caption" color="text.secondary" noWrap>
          {host}
        </Typography>
      </Box>
    </Box>
  )
}
