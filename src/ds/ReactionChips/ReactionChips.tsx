// Local design system: the reactions of a message, as Messenger draws them:
// one pill, the emojis side by side, then the number of people who reacted
// (« 😲 ❤️ 2 »; no number for one person: « 💜 »). Each emoji is a button
// that toggles the user's own; a pill of one emoji toggles it from anywhere
// on it, its count and padding too. The whole pill is light blue (the primary
// tint) with a blue border when one of its emojis is the user's own, a folded
// one too. Hovering
// the pill names who reacted, each person once (all up to 6, else the first 5
// and « +N »); who gave which emoji is in the « Reactions » row of the menu of
// the message. Past 12 emojis, « +N » takes the place of the others (D632).
// Candidate for twake-ui.
import { Fragment, type ReactElement } from 'react'

import { Box, Tooltip, type Theme } from '@linagora/twake-mui'

import { capitalisedName } from '@/ds/capitalisedName'
import { rem } from '@/ds/rem'
import { formatCount, tabularNums } from '@/ds/text'

export interface ReactionChip {
  key: string
  count: number
  isOwn: boolean
  /** « React with 👍 (2) », « Remove your 👍 ». */
  label: string
  /** Who gave it, by id: counted once in the total, named on hover over the pill. */
  reactors?: readonly Reactor[]
}

export interface Reactor {
  id: string
  name: string
}

/** The emojis of the pill; the others are counted in « +N » (D632). */
const MAX_CHIPS = 12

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
  lineHeight: 1,
  // 2 → 3: the pill keeps its width
  ...tabularNums
}

/**
 * The pill holding an emoji of the user: light blue, as an own bubble, with a
 * border of the primary colour in place of the divider. Opaque (mixed with the
 * paper, not a see-through colour): it sits over the bubble.
 */
const OWN_PILL = {
  borderColor: 'primary.main',
  backgroundColor: (theme: Theme): string =>
    `color-mix(in srgb, ${theme.vars.palette.primary.main} 16%, ${theme.vars.palette.background.paper})`
}

const POINTER = { cursor: 'pointer' }

/** One emoji: a 24 px target. */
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
  '&:focus-visible': { outline: '2px solid', outlineColor: 'primary.main' }
}

/** Each person once, by id: two emojis from one person count them once. */
function uniqueReactors(reactions: readonly ReactionChip[]): Reactor[] {
  const byId = new Map<string, Reactor>()
  for (const reaction of reactions)
    for (const reactor of reaction.reactors ?? [])
      if (!byId.has(reactor.id)) byId.set(reactor.id, reactor)
  return [...byId.values()]
}

/** How many people reacted; without the people (not known), the counts add up. */
function totalPeople(reactions: readonly ReactionChip[]): number {
  const people = uniqueReactors(reactions).length
  return people > 0
    ? people
    : reactions.reduce((sum, reaction) => sum + reaction.count, 0)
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

/** The click of the pill: toggles its only emoji; none when it holds several. */
function pillClick(
  only: ReactionChip | undefined,
  onToggle: (key: string) => void
): (() => void) | undefined {
  if (!only) return undefined
  return () => {
    onToggle(only.key)
  }
}

/**
 * The reactions of a message, as one pill.
 *
 * How it works: plain render from the props, no state. With one emoji the
 * click handler is on the pill, and the click of the emoji button bubbles up
 * to it (one toggle per click, keyboard included: Enter and Space on a button
 * send a click); with several, each button has its own handler and the pill
 * none, since a click on the count would not say which emoji.
 *
 * Used by: MessageItem, ImageAlbum (in the `reactions` of MessageBubble).
 *
 * @param reactions - one entry per emoji, in the order drawn
 * @param onToggle - adds or removes the user's own reaction with that emoji
 */
export function ReactionChips({
  reactions,
  onToggle
}: {
  reactions: readonly ReactionChip[]
  onToggle: (key: string) => void
}): ReactElement | null {
  if (reactions.length === 0) return null
  const names = uniqueReactors(reactions).map(reactor => reactor.name)
  const total = totalPeople(reactions)
  // One emoji: the whole pill is its target
  const only = reactions.length === 1 ? reactions[0] : undefined
  // Every emoji counts, those folded behind « +N » too
  const hasOwn = reactions.some(reaction => reaction.isOwn)
  const shown = reactions.slice(0, MAX_CHIPS)
  const hidden = reactions.length - shown.length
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
      <Box
        data-testid="reactions"
        sx={[PILL, hasOwn && OWN_PILL, only !== undefined && POINTER]}
        onClick={pillClick(only, onToggle)}
      >
        {shown.map(reaction => (
          <Box
            key={reaction.key}
            component="button"
            type="button"
            data-testid="reaction"
            aria-label={reaction.label}
            aria-pressed={reaction.isOwn}
            sx={EMOJI}
            // Alone, its click goes up to the pill: one toggle, not two
            onClick={
              only
                ? undefined
                : () => {
                    onToggle(reaction.key)
                  }
            }
          >
            {reaction.key}
          </Box>
        ))}
        {hidden > 0 ? (
          <Box component="span" sx={{ pl: 0.25 }}>
            {`+${formatCount(hidden)}`}
          </Box>
        ) : null}
        {/* One person: the emoji says it all, no « 1 » */}
        {total > 1 ? (
          <Box component="span" sx={{ pl: 0.25, pr: 0.5 }}>
            {formatCount(total)}
          </Box>
        ) : null}
      </Box>
    </Tooltip>
  )
}
