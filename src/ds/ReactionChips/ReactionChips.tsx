// Local design system: the reactions of a message, one small pill per emoji,
// side by side (Clément, 2026-11-23; reverses the single pill of D738/D746).
// A pill shows its emoji, then the number of people who gave it when more
// than one (« 👍 2 »; one person: « 👍 »); no total across emojis. Each pill
// is one button that toggles the user's own reaction with that emoji, from
// anywhere on it. A pill the user gave is light blue (the primary tint) with
// a blue border, and pressed. Hovering a pill names who gave that emoji (all
// up to 6, else the first 5 and « +N »). Past 12 emojis, « +N » takes the
// place of the others (D632). In a flat row (« All on the left », Figma
// 2026-12-09) a pill always shows its number, even « 1 », and a last pill with
// a smiley adds a reaction. Candidate for twake-ui.
import { Fragment, type ReactElement } from 'react'

import { Icon } from '@linagora/twake-icons'
import { Box, Tooltip, type Theme } from '@linagora/twake-mui'

import { capitalisedName } from '@/ds/capitalisedName'
import { Smiley } from '@/ds/icons'
import { pressable } from '@/ds/motion'
import { rem } from '@/ds/rem'
import { formatCount, tabularNums } from '@/ds/text'

export interface ReactionChip {
  key: string
  count: number
  isOwn: boolean
  /** « React with 👍 (2) », « Remove your 👍 ». */
  label: string
  /** Who gave it, by id: named on hover over its pill. */
  reactors?: readonly Reactor[]
}

export interface Reactor {
  id: string
  name: string
}

/** The pills drawn; the others are counted in « +N » (D632). */
const MAX_CHIPS = 12

/** Up to this many people are all named; beyond, the first ones and « +N ». */
const MAX_NAMES = 6
const NAMES_WHEN_MORE = 5

/** A pill: a 24 px button with round ends, on the paper of the bubbles. */
const PILL = {
  all: 'unset',
  boxSizing: 'border-box',
  cursor: 'pointer',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  minWidth: 24,
  height: 24,
  px: 0.75,
  gap: 0.5,
  borderRadius: '12px',
  border: 1,
  borderColor: 'divider',
  backgroundColor: 'background.paper',
  fontSize: rem(13),
  fontWeight: 500,
  lineHeight: 1,
  // 2 → 3: the pill keeps its width
  ...tabularNums,
  ...pressable,
  '&:focus-visible': { outline: '2px solid', outlineColor: 'primary.main' }
}

/**
 * The pill of an emoji the user gave: light blue, as an own bubble, with a
 * border of the primary colour in place of the divider. Opaque (mixed with the
 * paper, not a see-through colour): it sits over the bubble.
 */
const OWN_PILL = {
  borderColor: 'primary.main',
  backgroundColor: (theme: Theme): string =>
    `color-mix(in srgb, ${theme.vars.palette.primary.main} 16%, ${theme.vars.palette.background.paper})`
}

/** The names, each once by id, each with its capital (D209): `::first-letter` needs a box. */
function Names({ reactors }: { reactors: readonly Reactor[] }): ReactElement {
  const names = [
    ...new Map(reactors.map(reactor => [reactor.id, reactor.name])).values()
  ]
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

/**
 * The reactions of a message, one pill per emoji.
 *
 * How it works: plain render from the props, no state. Each pill is a native
 * button, so a click anywhere on it (emoji, number, padding) and Enter or
 * Space send one click, one toggle. Its tooltip describes it (`describeChild`)
 * and never replaces its name, the label.
 *
 * Used by: MessageItem, ImageAlbum (in the `reactions` of MessageBubble).
 *
 * @param reactions - one entry per emoji, in the order drawn
 * @param onToggle - adds or removes the user's own reaction with that emoji
 * @param isFlat - a flat row: the number of one person shows, and `onAdd` has
 * its button
 * @param onAdd - opens the picker on the button it is given (flat row only)
 * @param addLabel - the name of that button
 */
export function ReactionChips({
  reactions,
  onToggle,
  isFlat = false,
  onAdd,
  addLabel
}: {
  reactions: readonly ReactionChip[]
  onToggle: (key: string) => void
  isFlat?: boolean
  onAdd?: (anchor: HTMLElement) => void
  addLabel?: string
}): ReactElement | null {
  if (reactions.length === 0) return null
  const shown = reactions.slice(0, MAX_CHIPS)
  const hidden = reactions.length - shown.length
  return (
    <Box
      data-testid="reactions"
      sx={{
        display: 'inline-flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        gap: 0.5,
        fontSize: rem(13),
        ...tabularNums
      }}
    >
      {shown.map(reaction => (
        <Tooltip
          key={reaction.key}
          title={
            reaction.reactors?.length ? (
              <Names reactors={reaction.reactors} />
            ) : (
              ''
            )
          }
          placement="top"
          // The names are the point of the pill, not a hint: sooner than the
          // second the theme gives a tooltip
          enterDelay={500}
          enterNextDelay={500}
          describeChild
        >
          <Box
            component="button"
            type="button"
            data-testid="reaction"
            aria-label={reaction.label}
            aria-pressed={reaction.isOwn}
            sx={[PILL, reaction.isOwn && OWN_PILL]}
            onClick={() => {
              onToggle(reaction.key)
            }}
          >
            <span>{reaction.key}</span>
            {/* One person: the emoji says it all, no « 1 » (a flat row shows it) */}
            {isFlat || reaction.count > 1 ? (
              <span>{formatCount(reaction.count)}</span>
            ) : null}
          </Box>
        </Tooltip>
      ))}
      {hidden > 0 ? <span>{`+${formatCount(hidden)}`}</span> : null}
      {isFlat && onAdd ? (
        <Box
          component="button"
          type="button"
          data-testid="reaction-add"
          aria-label={addLabel}
          sx={PILL}
          onClick={event => {
            onAdd(event.currentTarget)
          }}
        >
          <Icon icon={Smiley} size={14} />
        </Box>
      ) : null}
    </Box>
  )
}
