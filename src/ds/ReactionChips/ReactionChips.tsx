// Local design system: the reactions under a message, as the chips of the
// Feed of Twake Space: one chip per emoji, with the face of who gave it when
// they are alone, the count beyond; the user's own are highlighted and a
// click toggles them. Hovering a chip shows, right above it, its emoji and
// up to three names (« +N » beyond); its label for the screen readers keeps
// every name. With several emojis, a « … » opens who gave what.
// Candidate for twake-ui.
import { Fragment, useState, type ReactElement, type ReactNode } from 'react'

import {
  Box,
  Chip,
  List,
  ListItem,
  ListItemText,
  Popover,
  Tooltip
} from '@linagora/twake-mui'

import { capitalisedName } from '@/ds/capitalisedName'
import { rem } from '@/ds/rem'

export interface ReactionChip {
  key: string
  count: number
  isOwn: boolean
  /** « React with 👍 (2) », « Remove your 👍 ». */
  label: string
  /** Who gave it (« Pierre », « Marie »): shown on hover and read after the label. */
  names?: readonly string[]
  /** The faces of who gave it, in order: shown in place of the count up to three. */
  avatars?: readonly ReactNode[]
}

/** One person: their face. Several: the count (Feed of Twake Space). */
const MAX_AVATARS = 1

/** The names a chip's tooltip shows; the others are counted, and listed in « … ». */
const MAX_TOOLTIP_NAMES = 3

/**
 * The tooltip of one chip: « 🎉 Alice, Bob, Carol +2 ». The emoji first, so
 * that it reads as the people of that chip only, not of the whole message.
 */
function tooltipTitle(emoji: string, names: readonly string[]): string {
  const others = names.length - MAX_TOOLTIP_NAMES
  const shown = names.slice(0, MAX_TOOLTIP_NAMES).join(', ')
  return others > 0
    ? `${emoji} ${shown} +${String(others)}`
    : `${emoji} ${shown}`
}

/** The chip of the Feed: 28 px high, round ends, the count in 14 px medium. */
const CHIP = {
  height: 28,
  // Over the corners the theme gives every chip
  '&&': { borderRadius: '16px' },
  fontSize: rem(14),
  fontWeight: 500,
  '& .MuiChip-label': { pl: '6px', pr: '8px' },
  // Under the bubble, on the wallpaper: a paper as the bubbles
  '&.MuiChip-outlined': { backgroundColor: 'background.paper' }
}

/** What a chip shows: the emoji and the face of who gave it alone, else the count. */
function chipLabel(reaction: ReactionChip): ReactNode {
  if (
    !reaction.avatars ||
    reaction.avatars.length === 0 ||
    reaction.count > MAX_AVATARS
  )
    return `${reaction.key} ${String(reaction.count)}`
  return (
    <Box
      component="span"
      sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5 }}
    >
      {reaction.key}
      <Box
        component="span"
        data-testid="reaction-avatars"
        sx={{
          display: 'inline-flex',
          '& > *:not(:first-of-type)': { ml: -0.5 }
        }}
      >
        {reaction.avatars}
      </Box>
    </Box>
  )
}

export function ReactionChips({
  reactions,
  onToggle,
  moreLabel
}: {
  reactions: readonly ReactionChip[]
  onToggle: (key: string) => void
  /** « Who reacted »: names the « … » shown once there are several emojis. */
  moreLabel?: string
}): ReactElement | null {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  if (reactions.length === 0) return null
  return (
    <Box
      data-testid="reactions"
      sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5 }}
    >
      {reactions.map(reaction => (
        <Tooltip
          key={reaction.key}
          // Text, as MUI gives a text title to its child for the screen readers
          title={
            reaction.names ? tooltipTitle(reaction.key, reaction.names) : ''
          }
          placement="top"
          describeChild
        >
          <Chip
            size="small"
            data-testid="reaction"
            sx={CHIP}
            label={chipLabel(reaction)}
            aria-label={
              reaction.names
                ? `${reaction.label}: ${reaction.names.join(', ')}`
                : reaction.label
            }
            aria-pressed={reaction.isOwn}
            color={reaction.isOwn ? 'primary' : 'default'}
            variant={reaction.isOwn ? 'filled' : 'outlined'}
            onClick={() => {
              onToggle(reaction.key)
            }}
          />
        </Tooltip>
      ))}
      {moreLabel !== undefined && reactions.length > 1 ? (
        <>
          <Chip
            size="small"
            variant="outlined"
            data-testid="reactions-more"
            label="…"
            aria-label={moreLabel}
            aria-haspopup="dialog"
            aria-expanded={anchor !== null}
            sx={CHIP}
            onClick={event => {
              setAnchor(event.currentTarget)
            }}
          />
          <Popover
            anchorEl={anchor}
            open={anchor !== null}
            onClose={() => {
              setAnchor(null)
            }}
            anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }}
            slotProps={{ paper: { 'aria-label': moreLabel, role: 'dialog' } }}
          >
            <List dense data-testid="reactions-who" sx={{ maxWidth: 320 }}>
              {reactions.map(reaction => (
                <ListItem key={reaction.key} sx={{ gap: 1.5 }}>
                  <Box component="span" aria-hidden sx={{ fontSize: 20 }}>
                    {reaction.key}
                  </Box>
                  <ListItemText
                    primary={
                      reaction.names ? (
                        <Names names={reaction.names} />
                      ) : (
                        String(reaction.count)
                      )
                    }
                    slotProps={{ primary: { variant: 'body2' } }}
                  />
                </ListItem>
              ))}
            </List>
          </Popover>
        </>
      ) : null}
    </Box>
  )
}

/** The names, each with its capital (D209): `::first-letter` needs a box. */
function Names({ names }: { names: readonly string[] }): ReactElement {
  return (
    <>
      {names.map((name, index) => (
        <Fragment key={index}>
          {index > 0 && ', '}
          <Box
            component="span"
            className={capitalisedName(name)}
            sx={{ display: 'inline-block' }}
          >
            {name}
          </Box>
        </Fragment>
      ))}
    </>
  )
}
