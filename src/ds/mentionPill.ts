// Local design system: a mention of a person, a room or everyone, as Discord
// draws it: the name in bold, in the blue of links, on a pale blue block,
// never underlined (Clément, 2026-11-09). The bubbles and the composer draw
// it alike.
import { CAN_HOVER } from './hover'

// The block is the colour of the name, faded: it follows the dark scheme
// with it, and needs no theme with CSS variables (a bare MUI theme in tests)
const block = (percent: number): string =>
  `color-mix(in srgb, currentColor ${String(percent)}%, transparent)`

/** The pill of a mention: « @room », a name in the composer. */
export const MENTION_PILL = {
  color: 'primary.dark',
  fontWeight: 600,
  textDecoration: 'none',
  // Over the light blue of own bubbles too
  backgroundColor: block(15),
  borderRadius: '4px',
  px: '2px',
  // A long name over several lines: each line a pill of its own, rounded
  WebkitBoxDecorationBreak: 'clone',
  boxDecorationBreak: 'clone'
} as const

/** The pill of a mention that opens a person or a room: stronger on hover. */
export const MENTION_LINK = {
  ...MENTION_PILL,
  [CAN_HOVER]: {
    '&:hover': { backgroundColor: block(25), textDecoration: 'none' }
  }
} as const
