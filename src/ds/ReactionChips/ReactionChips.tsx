// Local design system: the reactions under a message, as the chips of the
// Feed of Twake Space: one chip per emoji, with the face of who gave it when
// they are alone, the count beyond; the user's own are highlighted and a
// click toggles them (a translucent primary tint with a primary border, not a
// solid fill). Hovering a chip shows, right above it, its emoji and
// up to three names (« +N » beyond); its label for the screen readers keeps
// every name. With several emojis, when at least one has several people (a
// one-person chip already shows its face), a « … » opens who gave what; past
// 12 chips, « +N » takes its place.
// Candidate for twake-ui.
import { Fragment, useState, type ReactElement, type ReactNode } from 'react'

import {
  Box,
  Chip,
  List,
  ListItem,
  ListItemText,
  Popover,
  Tooltip,
  type Theme
} from '@linagora/twake-mui'

import { capitalisedName } from '@/ds/capitalisedName'
import { rem } from '@/ds/rem'
import { formatCount, tabularNums } from '@/ds/text'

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

/** The chips under a message; the others are counted in « +N » (D632). */
const MAX_CHIPS = 12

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
  // 1 → 2: the chip keeps its width, its neighbours stay where they are
  ...tabularNums,
  '& .MuiChip-label': { pl: '6px', pr: '8px' },
  // Under the bubble, on the wallpaper: a paper as the bubbles
  '&.MuiChip-outlined': { backgroundColor: 'background.paper' }
}

/** The user's own reaction: outlined, tinted by the primary colour (follows the dark scheme). */
const OWN = {
  '&.MuiChip-outlined': {
    backgroundColor: (theme: Theme): string =>
      `rgba(${theme.vars.palette.primary.mainChannel} / 0.16)`,
    borderColor: 'primary.main',
    color: 'text.primary'
  }
}

/** What a chip shows: the emoji and the face of who gave it alone, else the count. */
function chipLabel(reaction: ReactionChip): ReactNode {
  if (
    !reaction.avatars ||
    reaction.avatars.length === 0 ||
    reaction.count > MAX_AVATARS
  )
    return `${reaction.key} ${formatCount(reaction.count)}`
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

/**
 * The reactions under a message: one chip per emoji (12 at most, « +N »
 * beyond), a click toggles the user's own; « … » or « +N » opens who gave
 * what, every reaction listed.
 *
 * Used by: MessageItem, ImageAlbum.
 */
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
  if (reactions.length === 0) return null
  // 500 different emojis never make a wall of chips: about two lines (D632)
  const shown = reactions.slice(0, MAX_CHIPS)
  const hidden = reactions.length - shown.length
  return (
    <Box
      data-testid="reactions"
      sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5 }}
    >
      {shown.map(reaction => (
        <OneReaction
          key={reaction.key}
          reaction={reaction}
          onToggle={onToggle}
        />
      ))}
      {hidden > 0 ||
      (moreLabel !== undefined &&
        reactions.length > 1 &&
        reactions.some(reaction => reaction.count > MAX_AVATARS)) ? (
        <WhoReacted
          reactions={reactions}
          label={hidden > 0 ? `+${formatCount(hidden)}` : '…'}
          moreLabel={moreLabel}
        />
      ) : null}
    </Box>
  )
}

/** The chip of one emoji, its names in its tooltip and its label. */
function OneReaction({
  reaction,
  onToggle
}: {
  reaction: ReactionChip
  onToggle: (key: string) => void
}): ReactElement {
  return (
    <Tooltip
      // Text, as MUI gives a text title to its child for the screen readers
      title={reaction.names ? tooltipTitle(reaction.key, reaction.names) : ''}
      placement="top"
      describeChild
    >
      <Chip
        size="small"
        data-testid="reaction"
        sx={reaction.isOwn ? [CHIP, OWN] : CHIP}
        label={chipLabel(reaction)}
        aria-label={
          reaction.names
            ? `${reaction.label}: ${reaction.names.join(', ')}`
            : reaction.label
        }
        aria-pressed={reaction.isOwn}
        variant="outlined"
        onClick={() => {
          onToggle(reaction.key)
        }}
      />
    </Tooltip>
  )
}

/**
 * The « … » chip (« +N » when chips are left out) and the popover it opens:
 * every reaction of the message with who gave it.
 */
function WhoReacted({
  reactions,
  label,
  moreLabel
}: {
  reactions: readonly ReactionChip[]
  label: string
  moreLabel: string | undefined
}): ReactElement {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  return (
    <>
      <Chip
        size="small"
        variant="outlined"
        data-testid="reactions-more"
        label={label}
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
        <List
          dense
          data-testid="reactions-who"
          // A long Matrix id among the names wraps, never scrolls sideways
          sx={{ maxWidth: 320, overflowWrap: 'anywhere' }}
        >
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
                    formatCount(reaction.count)
                  )
                }
                slotProps={{ primary: { variant: 'body2' } }}
              />
            </ListItem>
          ))}
        </List>
      </Popover>
    </>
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
