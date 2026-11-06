// Local design system: an empty area as Twake Space draws it (Figma
// « empty states »): an illustration, a title, an optional action,
// centred over the whole area in the shared empty card. Candidate for twake-ui.
import { type ReactElement, type ReactNode } from 'react'

import { Box, Typography, useTheme } from '@linagora/twake-mui'

import { emptyCardSx } from '../EmptyConversation/EmptyConversation'

export function EmptyState({
  image,
  title,
  children,
  isInline = false,
  'data-testid': testId
}: {
  /** The URL of the illustration. */
  image: string
  title: string
  /** Under the title: a button. */
  children?: ReactNode
  /** In the flow, under what the area already shows, not over it. */
  isInline?: boolean
  'data-testid'?: string
}): ReactElement {
  const theme = useTheme()
  return (
    // Over the whole area of the closest positioned parent, so it is
    // centred whatever scrolls around it; inline, in the flow, centred across
    <Box
      data-testid={testId}
      sx={{
        ...(isInline ? {} : { position: 'absolute', inset: 0 }),
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        p: 3
      }}
    >
      <Box sx={emptyCardSx(theme, 'wide')}>
        <Box
          component="img"
          src={image}
          alt=""
          sx={{ width: 126, height: 126, flexShrink: 0 }}
        />
        <Typography variant="subtitle1" component="p" sx={{ fontWeight: 500 }}>
          {title}
        </Typography>
        {children}
      </Box>
    </Box>
  )
}
