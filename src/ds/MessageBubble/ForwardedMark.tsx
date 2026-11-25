import { type ComponentProps, type ReactElement } from 'react'

import { Icon, Warn } from '@linagora/twake-icons'
import { Typography } from '@linagora/twake-mui'

import { Forward } from '@/ds/icons'

/**
 * A line at the top of a bubble, an icon and words: a plain line inside its
 * padding, above the quote, the text and any picture, never over them. It
 * takes its place at the first render (nothing appears on hover, so the
 * bubble never moves). Draws nothing without a label.
 */
function BubbleMark({
  label,
  icon,
  testId,
  color,
  isItalic
}: {
  label: string | null | undefined
  icon: ComponentProps<typeof Icon>['icon']
  testId: string
  /** A palette token of the theme (a CSS variable): light and dark schemes. */
  color: string
  isItalic?: boolean
}): ReactElement | null {
  if (!label) return null
  return (
    <Typography
      variant="caption"
      component="div"
      color={color}
      data-testid={testId}
      sx={{
        display: 'flex',
        alignItems: 'center',
        gap: 0.5,
        mb: 0.25,
        fontStyle: isItalic ? 'italic' : undefined
      }}
    >
      {/* Decorative: the label beside it says it */}
      <Icon icon={icon} size={14} aria-hidden />
      {label}
    </Typography>
  )
}

/**
 * The line « Forwarded message » at the top of a bubble: the reader sees at
 * once that the sender passed the message on and did not write it.
 *
 * Used by: MessageBubble.
 */
export function ForwardedMark({
  label
}: {
  label: string | null | undefined
}): ReactElement | null {
  return (
    <BubbleMark
      label={label}
      icon={Forward}
      testId="message-forwarded-mark"
      color="text.secondary"
      isItalic
    />
  )
}

/**
 * The line that says the encryption did not vouch for a message (issue
 * #1448): « Not encrypted » for one that came in the clear in an encrypted
 * room, « Sent from an unverified device » for one its owner's device did
 * not sign. The orange of the theme (`warning.main`, a CSS variable of
 * `theme.vars`, so the dark scheme too), the one of inline code, readable on
 * both bubbles.
 *
 * Used by: MessageBubble.
 */
export function ShieldMark({
  label
}: {
  label: string | null | undefined
}): ReactElement | null {
  return (
    <BubbleMark
      label={label}
      icon={Warn}
      testId="message-shield-mark"
      color="warning.main"
    />
  )
}
