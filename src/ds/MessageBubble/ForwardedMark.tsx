import { type ReactElement } from 'react'

import { Icon } from '@linagora/twake-icons'
import { Typography } from '@linagora/twake-mui'

import { Forward } from '@/ds/icons'

/**
 * The line « Forwarded message » at the top of a bubble: the reader sees at
 * once that the sender passed the message on and did not write it.
 *
 * A plain line of the bubble, inside its padding: it stands above the quote,
 * the text and any picture, never over them, and takes its place at the first
 * render (nothing appears on hover, so the bubble never moves). Its colour is
 * a token of the theme, so it follows the light and dark schemes. Draws
 * nothing without a label.
 *
 * Used by: MessageBubble.
 */
export function ForwardedMark({
  label
}: {
  label: string | null | undefined
}): ReactElement | null {
  if (!label) return null
  return (
    <Typography
      variant="caption"
      component="div"
      color="text.secondary"
      data-testid="message-forwarded-mark"
      sx={{
        display: 'flex',
        alignItems: 'center',
        gap: 0.5,
        mb: 0.25,
        fontStyle: 'italic'
      }}
    >
      {/* Decorative: the label beside it says it */}
      <Icon icon={Forward} size={14} aria-hidden />
      {label}
    </Typography>
  )
}
