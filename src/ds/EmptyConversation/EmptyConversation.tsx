import { type ReactElement, type ReactNode } from 'react'

import { Box, type Theme, Typography, useTheme } from '@linagora/twake-mui'

import { Arriving } from '../Arriving/Arriving'

export const emptyCardSx = (theme: Theme, size: 'narrow' | 'wide' = 'narrow') =>
  ({
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: 1.5,
    ...(size === 'wide' ? { maxWidth: 320 } : { width: 268, maxWidth: '100%' }),
    p: 3,
    borderRadius: '14px',
    textAlign: 'center',
    backgroundColor: theme.alpha(theme.vars.palette.background.paper, 0.8),
    backdropFilter: 'blur(8px)',
    '@media (prefers-reduced-transparency: reduce)': {
      backgroundColor: theme.vars.palette.background.paper,
      backdropFilter: 'none'
    }
  }) as const

export function EmptyConversation({
  title,
  hint,
  description,
  points,
  action,
  isInline = false
}: {
  title: string
  hint?: string
  description?: string
  points?: readonly string[]
  action?: ReactNode
  isInline?: boolean
}): ReactElement {
  const theme = useTheme()
  const CARD_SX = emptyCardSx(theme, action !== undefined ? 'wide' : 'narrow')
  const content = (
    <>
      <Arriving isInline from="translateY(8px) scale(0.97)" ms={300}>
        <Box
          component="img"
          src="/images/mascot-new-chat.svg"
          alt=""
          sx={{ width: 126, height: 126 }}
        />
      </Arriving>
      <Typography
        variant="subtitle1"
        component="p"
        sx={{ fontWeight: 500, textWrap: 'balance' }}
      >
        {title}
      </Typography>
      {hint ? (
        <Typography variant="body2" color="text.secondary">
          {hint}
        </Typography>
      ) : null}
      {description ? (
        <Typography variant="body2" color="text.secondary">
          {description}
        </Typography>
      ) : null}
      {points?.length ? (
        <Box
          component="ul"
          sx={{
            m: 0,
            p: 0,
            listStyle: 'none',
            alignSelf: 'stretch',
            textAlign: 'start',
            display: 'flex',
            flexDirection: 'column',
            gap: 1
          }}
        >
          {points.map(point => (
            <Typography
              key={point}
              component="li"
              variant="caption"
              color="text.secondary"
              sx={{ fontWeight: 500 }}
            >
              <span aria-hidden>✅ </span>
              {point}
            </Typography>
          ))}
        </Box>
      ) : null}
    </>
  )
  return (
    <Box
      sx={
        isInline
          ? { display: 'flex', justifyContent: 'center', p: 3 }
          : {
              position: 'absolute',
              inset: 0,
              display: 'flex',
              justifyContent: 'center',
              alignItems: 'center',
              overflow: 'auto',
              p: 3
            }
      }
    >
      <Box data-testid="empty-conversation" sx={CARD_SX}>
        {content}
        {action ?? null}
      </Box>
    </Box>
  )
}
