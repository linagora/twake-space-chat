// Local design system: a conversation without any message yet, as the
// Twake Matrix Figma draws it (« Congratulations on your new chat! », node
// 43856:44718): a translucent card, the mascot, a title, a hint, what the
// conversation offers ticked. A press puts the caret in the message field.
// Candidate for twake-ui.
import { type ReactElement, type ReactNode } from 'react'

import {
  Box,
  ButtonBase,
  type Theme,
  Typography,
  useTheme
} from '@linagora/twake-mui'

import { Arriving } from '../Arriving/Arriving'

/**
 * The card of every empty area (new chat, empty channel, nothing selected):
 * one surface, border, radius and spacing.
 */
export const emptyCardSx = (theme: Theme, size: 'narrow' | 'wide' = 'narrow') =>
  ({
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: 1.5,
    // The width of the Figma card; wider for buttons (assistant, Broadcast)
    ...(size === 'wide' ? { maxWidth: 320 } : { width: 268, maxWidth: '100%' }),
    p: 3,
    borderRadius: '14px',
    border: 1,
    borderColor: 'divider',
    textAlign: 'center',
    // A translucent card over the wallpaper, readable on it (D186)
    backgroundColor: theme.alpha(theme.vars.palette.background.paper, 0.8),
    backdropFilter: 'blur(8px)'
  }) as const

export function EmptyConversation({
  title,
  hint,
  description,
  points,
  onClick,
  action,
  isInline = false
}: {
  /** « No message yet ». */
  title: string
  /** « Send a message or tap the greeting », under the title. */
  hint?: string
  /** A paragraph under the title: what the conversation is for. */
  description?: string
  /** What the conversation offers, a tick before each, under the title. */
  points?: readonly string[]
  /** Without it, and without `action`, the card is no button. */
  onClick?: () => void
  /**
   * A button under the title. The card then is no button itself: a button
   * may not hold another.
   */
  action?: ReactNode
  /** At the top of the conversation, above its messages, not over it. */
  isInline?: boolean
}): ReactElement {
  const theme = useTheme()
  const CARD_SX = emptyCardSx(theme, action !== undefined ? 'wide' : 'narrow')
  const content = (
    <>
      {/* A greeting that rises once: a new conversation is rare (D34) */}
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
        // Two even lines, as the Figma card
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
    // Over the whole area of the closest positioned parent, centred both ways
    // as EmptyState is (a card taller than the area scrolls); inline, in the
    // flow of the messages, centred across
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
      {action || !onClick ? (
        <Box data-testid="empty-conversation" sx={CARD_SX}>
          {content}
          {action ?? null}
        </Box>
      ) : (
        <ButtonBase
          data-testid="empty-conversation"
          onClick={onClick}
          sx={{
            ...CARD_SX,
            '&.Mui-focusVisible': { outline: 2, outlineColor: 'primary.main' }
          }}
        >
          {content}
        </ButtonBase>
      )}
    </Box>
  )
}
