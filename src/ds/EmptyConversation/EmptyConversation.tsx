// Local design system: a conversation without any message yet, as the
// Flutter Twake Chat draws it: the mascot waving, a title, a hint. A
// press puts the caret in the message field. Candidate for twake-ui.
import { type ReactElement, type ReactNode } from 'react'

import { Box, ButtonBase, Typography, useTheme } from '@linagora/twake-mui'

import { Arriving } from '../Arriving/Arriving'

const cardSx = (background: string) =>
  ({
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: 1,
    maxWidth: 320,
    p: 3,
    borderRadius: '16px',
    textAlign: 'center',
    // A translucent card over the wallpaper, readable on it (D186)
    backgroundColor: background,
    backdropFilter: 'blur(8px)'
  }) as const

export function EmptyConversation({
  title,
  hint,
  description,
  onClick,
  action
}: {
  /** « No message yet ». */
  title: string
  /** « Send a message or tap the greeting », under the title. */
  hint?: string
  /** A paragraph under the title: what the conversation is for. */
  description?: string
  onClick: () => void
  /**
   * A button under the title. The card then is no button itself: a button
   * may not hold another.
   */
  action?: ReactNode
}): ReactElement {
  const theme = useTheme()
  const CARD_SX = cardSx(theme.alpha(theme.vars.palette.background.paper, 0.8))
  const content = (
    <>
      {/* A greeting that rises once: a new conversation is rare (D34) */}
      <Arriving isInline from="translateY(8px) scale(0.97)" ms={300}>
        <Box
          component="img"
          src="/images/mascot-new-chat.svg"
          alt=""
          sx={{ width: 112, height: 112 }}
        />
      </Arriving>
      <Typography variant="h5" component="p" sx={{ fontWeight: 700 }}>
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
    </>
  )
  return (
    <Box sx={{ display: 'flex', justifyContent: 'center', p: 3 }}>
      {action ? (
        <Box data-testid="empty-conversation" sx={CARD_SX}>
          {content}
          {action}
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
