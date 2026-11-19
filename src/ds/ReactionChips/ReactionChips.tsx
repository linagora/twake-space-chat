// Local design system: the reactions of a message, as Messenger draws them:
// one pill, the emojis side by side, then the number of people who reacted
// (« 😲 ❤️ 2 »). Each emoji is a button that toggles the user's own; the
// user's own are tinted by the primary colour. Hovering the pill names who
// reacted, each person once (all up to 6, else the first 5 and « +N »); who
// gave which emoji is in the « Reactions » row of the menu of the message.
// Candidate for twake-ui.
import { Fragment, type ReactElement } from 'react'

import { Box, Tooltip, type Theme } from '@linagora/twake-mui'

import { capitalisedName } from '@/ds/capitalisedName'
import { rem } from '@/ds/rem'

export interface ReactionChip {
  key: string
  count: number
  isOwn: boolean
  /** « React with 👍 (2) », « Remove your 👍 ». */
  label: string
  /** Who gave it (« Pierre », « Marie »): named on hover over the pill. */
  names?: readonly string[]
}

/** Up to this many people are all named; beyond, the first ones and « +N ». */
const MAX_NAMES = 6
const NAMES_WHEN_MORE = 5

/** The pill: 24 px high, round ends, on the paper of the bubbles. */
const PILL = {
  display: 'inline-flex',
  alignItems: 'center',
  height: 24,
  px: 0.5,
  gap: 0.25,
  borderRadius: '12px',
  border: 1,
  borderColor: 'divider',
  backgroundColor: 'background.paper',
  fontSize: rem(13),
  fontWeight: 500,
  lineHeight: 1
}

/** One emoji: a 24 px target, tinted when it is the user's own. */
const EMOJI = {
  all: 'unset',
  boxSizing: 'border-box',
  cursor: 'pointer',
  minWidth: 24,
  height: 24,
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  borderRadius: '12px',
  fontSize: rem(14),
  '&:focus-visible': { outline: '2px solid', outlineColor: 'primary.main' },
  '&[aria-pressed="true"]': {
    backgroundColor: (theme: Theme): string =>
      `rgba(${theme.vars.palette.primary.mainChannel} / 0.16)`
  }
}

/** Each person once: two emojis from one person name them once. */
function uniqueNames(reactions: readonly ReactionChip[]): string[] {
  return [...new Set(reactions.flatMap(reaction => reaction.names ?? []))]
}

/** The names, each with its capital (D209): `::first-letter` needs a box. */
function Names({ names }: { names: readonly string[] }): ReactElement {
  const shown =
    names.length > MAX_NAMES ? names.slice(0, NAMES_WHEN_MORE) : names
  const others = names.length - shown.length
  return (
    <>
      {shown.map((name, index) => (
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
      {others > 0 ? ` +${String(others)}` : null}
    </>
  )
}

export function ReactionChips({
  reactions,
  onToggle
}: {
  reactions: readonly ReactionChip[]
  onToggle: (key: string) => void
}): ReactElement | null {
  if (reactions.length === 0) return null
  const names = uniqueNames(reactions)
  return (
    <Tooltip
      title={names.length > 0 ? <Names names={names} /> : ''}
      placement="top"
      // The names are the point of the pill, not a hint: sooner than the
      // second the theme gives a tooltip
      enterDelay={500}
      enterNextDelay={500}
      describeChild
    >
      <Box data-testid="reactions" sx={PILL}>
        {reactions.map(reaction => (
          <Box
            key={reaction.key}
            component="button"
            type="button"
            data-testid="reaction"
            aria-label={reaction.label}
            aria-pressed={reaction.isOwn}
            sx={EMOJI}
            onClick={() => {
              onToggle(reaction.key)
            }}
          >
            {reaction.key}
          </Box>
        ))}
        <Box component="span" sx={{ pl: 0.25, pr: 0.5 }}>
          {reactions.reduce((total, reaction) => total + reaction.count, 0)}
        </Box>
      </Box>
    </Tooltip>
  )
}
