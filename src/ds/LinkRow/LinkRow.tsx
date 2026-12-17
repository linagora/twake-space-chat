import { type ReactElement } from 'react'

import { Box, Link, Typography } from '@linagora/twake-mui'

import { useDense } from '@/ds/Density/Density'

const THUMBNAIL = 56

export function LinkRow({
  href,
  title,
  description,
  imageSrc,
  onWebLinkClick
}: {
  href: string
  title: string | null
  description: string | null
  imageSrc: string | null
  onWebLinkClick?: (href: string) => boolean
}): ReactElement {
  let host = href
  try {
    host = new URL(href).hostname
  } catch {
    // Not a URL the browser reads: its first letter
  }
  const isDense = useDense()
  const letter = host
    .replace(/^www\./, '')
    .charAt(0)
    .toUpperCase()
  return (
    <Box
      component="li"
      data-testid="link-row"
      sx={{
        display: 'flex',
        alignItems: 'center',
        gap: 2,
        px: 2,
        py: isDense ? 0.75 : 1.5,
        borderBottom: 1,
        borderColor: 'divider'
      }}
    >
      {imageSrc ? (
        <Box
          component="img"
          src={imageSrc}
          alt=""
          sx={{
            width: THUMBNAIL,
            height: THUMBNAIL,
            flexShrink: 0,
            borderRadius: '8px',
            objectFit: 'cover'
          }}
        />
      ) : (
        <Box
          aria-hidden
          sx={{
            width: THUMBNAIL,
            height: THUMBNAIL,
            flexShrink: 0,
            borderRadius: '8px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            typography: 'h4',
            color: 'primary.contrastText',
            backgroundColor: 'primary.main'
          }}
        >
          {letter}
        </Box>
      )}
      <Box sx={{ minWidth: 0, flex: 1 }}>
        <Typography variant="body1" noWrap>
          {title ?? href}
        </Typography>
        {description ? (
          <Typography variant="body2" color="text.secondary" noWrap>
            {description}
          </Typography>
        ) : null}
        <Link
          href={href}
          data-testid="link-row-open"
          target="_blank"
          rel="noreferrer noopener"
          onClick={event => {
            const modified =
              event.button !== 0 ||
              event.metaKey ||
              event.ctrlKey ||
              event.shiftKey ||
              event.altKey
            if (!modified && onWebLinkClick?.(href)) event.preventDefault()
          }}
          variant="body2"
          noWrap
          sx={{ display: 'block' }}
        >
          {href}
        </Link>
      </Box>
    </Box>
  )
}

export function LinkList({
  children,
  'data-testid': testId
}: {
  children: ReactElement[]
  'data-testid'?: string
}): ReactElement {
  return (
    <Box
      component="ul"
      data-testid={testId}
      sx={{ m: 0, p: 0, listStyle: 'none' }}
    >
      {children}
    </Box>
  )
}
