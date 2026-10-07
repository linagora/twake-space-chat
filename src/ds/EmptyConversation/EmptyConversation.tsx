// Local design system: a conversation without any message yet, as the
// Flutter Twake Chat draws it: the mascot waving, an invitation, a title. A
// press puts the caret in the message field. Candidate for twake-ui.
import { type ReactElement } from 'react'

import { Box, ButtonBase, Typography } from '@linagora/twake-mui'

import { Arriving } from '../Arriving/Arriving'

export function EmptyConversation({
  title,
  hint,
  onClick
}: {
  /** « No message yet ». */
  title: string
  /** « Send a message or tap the greeting ». */
  hint: string
  onClick: () => void
}): ReactElement {
  return (
    <Box sx={{ display: 'flex', justifyContent: 'center', p: 3 }}>
      <ButtonBase
        data-testid="empty-conversation"
        onClick={onClick}
        sx={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 1,
          maxWidth: 420,
          p: 4,
          borderRadius: '16px',
          textAlign: 'center',
          // A card over the wallpaper, readable on it
          backgroundColor: 'background.paper',
          '&.Mui-focusVisible': { outline: 2, outlineColor: 'primary.main' }
        }}
      >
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
      </ButtonBase>
    </Box>
  )
}
