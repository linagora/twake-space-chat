// Local design system: a message centred in its area (sign-in, loading,
// nothing selected). Candidate for twake-ui (an `Empty` with actions).
import { type ReactElement, type ReactNode } from 'react'

import { Box, Typography, useTheme } from '@linagora/twake-mui'

import { emptyCardSx } from '../EmptyConversation/EmptyConversation'

export interface CenteredStateProps {
  title?: string
  text?: string
  /** Above the title: a logo, a progress indicator. */
  visual?: ReactNode
  /** An illustration above the text (a path in `public/`). */
  image?: string
  children?: ReactNode
  /** The whole page (sign-in, loading): its main landmark. */
  isPage?: boolean
  'data-testid'?: string
}

export function CenteredState({
  title,
  text,
  visual,
  image,
  children,
  isPage = false,
  'data-testid': testId
}: CenteredStateProps): ReactElement {
  const theme = useTheme()
  return (
    <Box
      component={isPage ? 'main' : 'div'}
      data-testid={testId}
      sx={{
        flex: 1,
        height: '100%',
        display: 'grid',
        placeItems: 'center',
        p: 3
      }}
    >
      <Box
        sx={
          // An illustration makes it an empty area: the shared card
          image
            ? emptyCardSx(theme, 'wide')
            : {
                maxWidth: 420,
                textAlign: 'center',
                display: 'grid',
                gap: 1.5,
                justifyItems: 'center'
              }
        }
      >
        {visual}
        {image ? (
          <Box
            component="img"
            data-testid="empty-illustration"
            src={image}
            alt=""
            sx={{ width: 116, height: 116 }}
          />
        ) : null}
        {title ? (
          <Typography variant="h3" component="h1">
            {title}
          </Typography>
        ) : null}
        {text ? (
          <Typography variant="body2" color="text.secondary">
            {text}
          </Typography>
        ) : null}
        {children}
      </Box>
    </Box>
  )
}
