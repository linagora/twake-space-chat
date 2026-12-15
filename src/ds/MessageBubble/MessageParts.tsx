// Local design system: the small pieces of the first line of a message, the
// same in a bubble and in a flat row: the time with its marks, and the name.
import { type ReactElement, type ReactNode } from 'react'

import { Icon, Pin } from '@linagora/twake-icons'
import { Box, Typography, useTheme } from '@linagora/twake-mui'

import { capitalisedName } from '@/ds/capitalisedName'
import { rem } from '@/ds/rem'
import { messageText } from '@/ds/text'

import { AuthorButton } from './AuthorButton'

/** The small « Bot » tag beside a name, as Telegram shows it. */
export function BotBadge({ label }: { label: string }): ReactElement {
  return (
    <Box
      component="span"
      data-testid="bot-badge"
      sx={{
        display: 'inline-block',
        // Beside a long name, in view: the name gives way
        flexShrink: 0,
        ml: 0.75,
        px: 0.75,
        borderRadius: 1,
        typography: 'caption',
        fontWeight: 600,
        lineHeight: '18px',
        color: 'text.secondary',
        border: 1,
        borderColor: 'divider',
        verticalAlign: 'middle'
      }}
    >
      {label}
    </Box>
  )
}

/**
 * The marks of a message before its time (pin, « edited », what the caller
 * adds) and the time with its send status, on one wrapping line.
 *
 * Used by: `MessageBubbleView`.
 */
export function MessageMeta({
  isPinned,
  pinnedLabel,
  editedLabel,
  beforeTime,
  time,
  status,
  isTrailing = false,
  isSecondary = false
}: {
  isPinned: boolean
  pinnedLabel: string | undefined
  editedLabel: string | null | undefined
  beforeTime: ReactNode
  time: ReactNode
  status: ReactNode
  /** Stands right after the text it follows, not pushed to the right edge */
  isTrailing?: boolean
  /** Flat header (designer, 2026-12-10): `text.secondary`, not the paler disabled one */
  isSecondary?: boolean
}): ReactElement {
  return (
    <Typography
      variant="caption"
      // Paler than the text, in its normal weight (Clément, 2026-11-23).
      // MUI 9 dropped the system props: Typography only knows the palette
      // keys (`textDisabled`); a path such as `text.disabled` is ignored.
      color={isSecondary ? 'textSecondary' : 'textDisabled'}
      sx={{
        fontWeight: 400,
        ml: isTrailing ? 0 : 'auto',
        display: 'inline-flex',
        alignItems: 'center',
        // The row aligns its bottom on the bottom of the 20 px text line, and
        // the middle of the lowercase letters sits 9 px above it: a box of 18
        // centres the clock and ticks there, as the flat rows do
        minHeight: rem(18),
        gap: 0.5,
        // Too narrow for the pin, « edited », a mark and the time on one
        // line: the row wraps between them, on the right, and none of them
        // breaks inside itself (a time on two lines, half a word)
        flexWrap: 'wrap',
        justifyContent: 'flex-end',
        whiteSpace: 'nowrap'
      }}
    >
      {isPinned ? (
        <Box
          component="span"
          role="img"
          aria-label={pinnedLabel}
          data-testid="message-pin-mark"
          sx={{ display: 'inline-flex' }}
        >
          <Icon icon={Pin} size={14} />
        </Box>
      ) : null}
      {editedLabel ? <span>{editedLabel}</span> : null}
      {beforeTime}
      {/* One item: the status never wraps away from its time */}
      <Box
        component="span"
        sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5 }}
      >
        {/* Digits fill only the top of a line box; trimmed to cap height and
            baseline, the row centres the icon on the digits (Chrome 133+,
            Safari 18.2+; ignored elsewhere) */}
        <Box component="span" sx={{ textBox: 'trim-both cap alphabetic' }}>
          {time}
        </Box>
        {status}
      </Box>
    </Typography>
  )
}

/**
 * The name of the author, a button when the author can be opened, with the
 * « Bot » tag beside it.
 *
 * Used by: `MessageBubbleView`.
 */
export function AuthorName({
  author,
  authorLabel,
  botLabel,
  authorMark,
  onAuthorClick,
  isFlat = false
}: {
  /** A flat row (Figma, 2026-12-09): bold, in the text colour. */
  isFlat?: boolean
  author: string
  authorLabel: string | undefined
  botLabel: string | null | undefined
  /** Beside the name: the emoji of the status of the author. */
  authorMark?: ReactNode
  onAuthorClick: (() => void) | undefined
}): ReactElement {
  const theme = useTheme()
  const palette = theme.vars.palette
  return (
    <Box
      sx={{
        display: 'flex',
        alignItems: 'center',
        mb: isFlat ? 0 : 0.25,
        minWidth: 0
      }}
    >
      <AuthorButton onClick={onAuthorClick} label={authorLabel}>
        <Typography
          variant="caption"
          component="div"
          noWrap
          dir="auto"
          // A capital first (D209), an id as it is (D383)
          className={capitalisedName(author)}
          sx={{
            // Figma « Bubble message »: label/medium, primary/main
            fontWeight: isFlat ? 600 : 500,
            // Flat: the size of the message text, no caption tracking
            // (designer request, 2026-12-10)
            ...(isFlat
              ? {
                  fontSize: messageText.fontSize,
                  lineHeight: messageText.lineHeight
                }
              : { letterSpacing: '0.5px' }),
            color: isFlat ? palette.text.primary : palette.primary.main
          }}
        >
          {author}
        </Typography>
      </AuthorButton>
      {authorMark ? (
        <Box
          component="span"
          // The mark takes the size of the name beside it
          sx={{
            ml: 0.5,
            flexShrink: 0,
            lineHeight: 1,
            fontSize: isFlat
              ? messageText.fontSize
              : theme.typography.caption.fontSize
          }}
        >
          {authorMark}
        </Box>
      ) : null}
      {botLabel ? <BotBadge label={botLabel} /> : null}
    </Box>
  )
}
