// Local design system: the message a link points at, quoted as a card in
// the message that links it (Clément, 2026-11-26, « option A »). Candidate
// for twake-ui.
import { type ReactElement, type ReactNode } from 'react'

import { Box, ButtonBase, useTheme } from '@linagora/twake-mui'

import { THUMBNAIL } from '../LinkPreviewCard/LinkPreviewCard'
import { CAN_HOVER } from '../hover'
import { EASE_OUT } from '../motion'
import { clampLines, oneLine } from '../text'

export interface LinkedMessageCardProps {
  /** « Open the message of Bob in Design »: the name of the button. */
  label: string
  /** The face of the sender, about 22 px. */
  avatar: ReactNode
  senderName: string
  roomName: string
  /** The day the message was sent, already written for the reader. */
  date: string
  /** The words of the message, or « Message deleted ». */
  text: string
  /** The text says the message is gone: muted, in italic. */
  isDeleted?: boolean
  /** The picture or the icon of the file of the message, drawn in a square. */
  thumbnail?: ReactNode
  /** Words of the message above it: it keeps its distance from them. */
  isBelowText?: boolean
  onOpen: () => void
}

/**
 * The quote card of a linked message: the face and name of its sender, the
 * room and the day on one line, its text cut at three lines and, when it has
 * a file, a small square at the right. One native button: a click or Enter
 * opens the message.
 *
 * How it works: plain layout, no state. Its border, radius and paper are
 * those of `LinkPreviewCard`, so that both read as the same family of cards;
 * the colours are the CSS variables of the theme (`theme.vars`), so they
 * follow the dark scheme.
 *
 * Used by: `ui/LinkedMessage` (in a bubble of MessageItem).
 */
export function LinkedMessageCard({
  label,
  avatar,
  senderName,
  roomName,
  date,
  text,
  isDeleted = false,
  thumbnail,
  isBelowText = false,
  onOpen
}: LinkedMessageCardProps): ReactElement {
  const { palette } = useTheme().vars
  return (
    <ButtonBase
      data-testid="linked-message"
      aria-label={label}
      onClick={onOpen}
      sx={{
        display: 'flex',
        alignItems: 'flex-start',
        justifyContent: 'flex-start',
        gap: 1.5,
        // As wide as a web preview, never wider than the bubble
        width: 320,
        maxWidth: '100%',
        mt: isBelowText ? 1 : 0,
        p: 1.5,
        textAlign: 'start',
        color: palette.text.primary,
        borderRadius: '12px',
        border: `1px solid ${palette.divider}`,
        backgroundColor: palette.background.paper,
        transition: `border-color 150ms ${EASE_OUT}`,
        [CAN_HOVER]: { '&:hover': { borderColor: palette.primary.main } },
        // Inside the card: the bubble around it clips nothing
        '&.Mui-focusVisible': {
          outline: `2px solid ${palette.primary.main}`,
          outlineOffset: -2
        }
      }}
    >
      <Box
        component="span"
        sx={{ flex: 1, minWidth: 0, display: 'grid', gap: 0.5 }}
      >
        <Box
          component="span"
          sx={{ display: 'flex', alignItems: 'center', gap: 1, minWidth: 0 }}
        >
          {avatar}
          {/* The name whole while it fits; the room and the day give way
              first, then the name, each under an ellipsis */}
          <Box
            component="span"
            dir="auto"
            sx={{
              flex: '0 1 auto',
              minWidth: 0,
              typography: 'subtitle2',
              fontWeight: 600,
              ...oneLine
            }}
          >
            {senderName}
          </Box>
          <Box
            component="span"
            sx={{
              flex: '1 1 0',
              minWidth: 0,
              typography: 'caption',
              color: palette.text.secondary,
              ...oneLine
            }}
          >
            <span dir="auto">{roomName}</span>
            {' · '}
            <span>{date}</span>
          </Box>
        </Box>
        <Box
          component="span"
          dir="auto"
          data-testid="linked-message-text"
          sx={{
            typography: 'body2',
            ...clampLines(3),
            ...(isDeleted
              ? { color: palette.text.secondary, fontStyle: 'italic' }
              : {})
          }}
        >
          {text}
        </Box>
      </Box>
      {thumbnail ? (
        <Box
          component="span"
          data-testid="linked-message-thumbnail"
          sx={{
            flexShrink: 0,
            display: 'grid',
            placeItems: 'center',
            width: THUMBNAIL,
            height: THUMBNAIL,
            overflow: 'hidden',
            borderRadius: '8px',
            color: palette.text.secondary,
            backgroundColor: palette.action.hover,
            // A picture fills the square, cut at its edges
            '& img': {
              display: 'block',
              width: '100%',
              height: '100%',
              objectFit: 'cover'
            }
          }}
        >
          {thumbnail}
        </Box>
      ) : null}
    </ButtonBase>
  )
}
