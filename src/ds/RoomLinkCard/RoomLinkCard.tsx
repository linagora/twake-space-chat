// Local design system: the room a link points at, drawn as a card in the
// message that links it (Clément, 2026-12-03, mock-up « A »), of the family
// of `LinkedMessageCard`. Candidate for twake-ui.
import { type ComponentProps, type ReactElement, type ReactNode } from 'react'

import { Icon } from '@linagora/twake-icons'
import { Box, Button, ButtonBase, useTheme } from '@linagora/twake-mui'

import { CAN_HOVER } from '../hover'
import { EASE_OUT } from '../motion'
import { clampLines, oneLine } from '../text'

export interface RoomLinkCardProps {
  /** « Open the room Club »: the name of the clickable area. */
  label: string
  /** The picture of the room, 40 px. */
  avatar: ReactNode
  name: string
  /** « Channel · 128 members », already written for the reader. */
  details: string
  topic?: string
  /** The word of the one button; none, no button. */
  actionLabel?: string
  onAction?: () => void
  /** The button shows but does not act (« Request sent », or busy). */
  isActionDisabled?: boolean
  /** A click on the card outside its button. */
  onOpen: () => void
  /** Words of the message above it: it keeps its distance from them. */
  isBelowText?: boolean
}

/**
 * The round 40 px mark of a card that has no picture to show (a link read
 * as it is, a room nobody describes): a neutral disc with an icon, never
 * initials that would read as a name. Decorative (`aria-hidden`).
 *
 * Used by: `ui/LinkedRoom`.
 */
export function RoomLinkMark({
  icon
}: {
  icon: ComponentProps<typeof Icon>['icon']
}): ReactElement {
  const { palette } = useTheme().vars
  return (
    <Box
      aria-hidden="true"
      data-testid="room-link-card-mark"
      sx={{
        width: 40,
        height: 40,
        borderRadius: '50%',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        color: palette.text.secondary,
        backgroundColor: palette.action.hover
      }}
    >
      <Icon icon={icon} size={20} />
    </Box>
  )
}

/**
 * The card of a room: its picture, name, « kind · members », its topic cut
 * at two lines and, in a foot, at most one small button.
 *
 * How it works: plain layout, no state. The card is NOT one button: a button
 * must not hold another, so the clickable area (named by `label`) and the
 * action button are siblings in a container. Border, radius and paper are
 * those of `LinkedMessageCard`; colours are the CSS variables of the theme
 * (`theme.vars`), so they follow the dark scheme.
 *
 * Used by: `ui/LinkedRoom` (in a bubble of MessageItem).
 */
export function RoomLinkCard({
  label,
  avatar,
  name,
  details,
  topic,
  actionLabel,
  onAction,
  isActionDisabled = false,
  onOpen,
  isBelowText = false
}: RoomLinkCardProps): ReactElement {
  const { palette } = useTheme().vars
  return (
    <Box
      data-testid="room-link-card"
      sx={{
        display: 'grid',
        gap: 1,
        width: 320,
        maxWidth: '100%',
        mt: isBelowText ? 1 : 0,
        p: 1.5,
        color: palette.text.primary,
        borderRadius: '12px',
        border: `1px solid ${palette.divider}`,
        backgroundColor: palette.background.paper,
        transition: `border-color 150ms ${EASE_OUT}`,
        [CAN_HOVER]: { '&:hover': { borderColor: palette.primary.main } }
      }}
    >
      <ButtonBase
        aria-label={label}
        data-testid="room-link-card-open"
        onClick={onOpen}
        sx={{
          display: 'flex',
          alignItems: 'flex-start',
          justifyContent: 'flex-start',
          gap: 1.5,
          minWidth: 0,
          textAlign: 'start',
          color: 'inherit',
          '&.Mui-focusVisible': {
            outline: `2px solid ${palette.primary.main}`,
            outlineOffset: 2
          }
        }}
      >
        <Box component="span" sx={{ flexShrink: 0, display: 'flex' }}>
          {avatar}
        </Box>
        <Box
          component="span"
          sx={{ flex: 1, minWidth: 0, display: 'grid', gap: 0.25 }}
        >
          <Box
            component="span"
            dir="auto"
            sx={{ typography: 'subtitle2', fontWeight: 600, ...clampLines(2) }}
          >
            {name}
          </Box>
          {details ? (
            <Box
              component="span"
              sx={{
                typography: 'caption',
                color: palette.text.secondary,
                ...oneLine
              }}
            >
              {details}
            </Box>
          ) : null}
          {topic ? (
            <Box
              component="span"
              dir="auto"
              data-testid="room-link-card-topic"
              sx={{ typography: 'body2', mt: 0.5, ...clampLines(2) }}
            >
              {topic}
            </Box>
          ) : null}
        </Box>
      </ButtonBase>
      {actionLabel ? (
        <Box sx={{ display: 'flex', justifyContent: 'flex-end' }}>
          <Button
            variant="outlined"
            size="small"
            data-testid="room-link-card-action"
            disabled={isActionDisabled}
            onClick={onAction}
            sx={{ minHeight: 28, whiteSpace: 'nowrap' }}
          >
            {actionLabel}
          </Button>
        </Box>
      ) : null}
    </Box>
  )
}
