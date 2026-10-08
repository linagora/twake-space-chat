// Local design system: a conversation without any message yet, as the
// Flutter Twake Chat draws it: the mascot waving, an invitation, a title. A
// press puts the caret in the message field. Candidate for twake-ui.
import { type ReactElement, type ReactNode } from 'react'

import { Box, ButtonBase, Typography } from '@linagora/twake-mui'

import { Arriving } from '../Arriving/Arriving'

const CARD_SX = {
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  gap: 1,
  maxWidth: 420,
  p: 4,
  borderRadius: '16px',
  textAlign: 'center',
  // A card over the wallpaper, readable on it
  backgroundColor: 'background.paper'
} as const

export function EmptyConversation({
  title,
  hint,
  description,
  onClick,
  action
}: {
  /** « No message yet ». */
  title: string
  /** « Send a message or tap the greeting ». */
  hint: string
  /** A paragraph under the title: what the conversation is for. */
  description?: string
  onClick: () => void
  /**
   * A button under the title. The card then is no button itself: a button
   * may not hold another.
   */
  action?: ReactNode
}): ReactElement {
  const content = (
    <>
      {/* A greeting that rises once: a new conversation is rare (D34) */}
      <Arriving isInline from="translateY(8px) scale(0.97)" ms={300}>
        <Box
          component="img"
          src="/images/mascot-new-chat.svg"
          alt=""
          sx={{ width: 160, height: 160 }}
        />
      </Arriving>
      <Typography variant="body1" color="text.secondary">
        {hint}
      </Typography>
      <Typography variant="h4" component="p" sx={{ fontWeight: 700 }}>
        {title}
      </Typography>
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
