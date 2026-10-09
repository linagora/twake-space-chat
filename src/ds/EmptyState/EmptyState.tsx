// Local design system: an empty area as Twake Space draws it (Figma
// « empty states »): a large illustration, a title, an optional action,
// centred over the whole area. Candidate for twake-ui.
import { type ReactElement, type ReactNode } from 'react'

import { Box, Typography } from '@linagora/twake-mui'

export function EmptyState({
  image,
  title,
  children,
  'data-testid': testId
}: {
  /** The URL of a 200 px illustration. */
  image: string
  title: string
  /** Under the title: a button. */
  children?: ReactNode
  'data-testid'?: string
}): ReactElement {
  return (
    // Over the whole area of the closest positioned parent, so it is
    // centred whatever scrolls around it
    <Box
      data-testid={testId}
      sx={{
        position: 'absolute',
        inset: 0,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 5,
        p: 3,
        textAlign: 'center'
      }}
    >
      <Box
        component="img"
        src={image}
        alt=""
        sx={{ width: 200, height: 200, flexShrink: 0 }}
      />
      <Typography variant="h3" component="p" sx={{ lineHeight: '32px' }}>
        {title}
      </Typography>
      {children}
    </Box>
  )
}
