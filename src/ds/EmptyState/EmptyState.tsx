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
  image: string
  title: string
  children?: ReactNode
  isInline?: boolean
  'data-testid'?: string
}): ReactElement {
  const theme = useTheme()
  return (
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
