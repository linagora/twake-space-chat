// Local design system: a mention of a person, a room or everyone, as Discord
// draws it: the name in bold, in blue, on a pale blue block, never
// underlined (Clément, 2026-11-09). The bubbles and the composer draw it
// alike.
import palette from '@linagora/twake-css/palette.json'
import { type Theme } from '@linagora/twake-mui'

import { CAN_HOVER } from './hover'

// The block is the blue of the theme (`primary.main`: Primary 600 in light,
// 400 in dark) faded over whatever is behind, a received or an own bubble.
// The name is a step darker (light) or lighter (dark) than `primary.dark` /
// `primary.light`: those miss 4.5:1 (WCAG AA) on the own bubbles. Measured
// on received / own bubbles: light 6.1 / 5.4, dark 5.9 / 4.9; on hover
// light 5.7 / 5.0, dark 5.3 / 4.6 (Clément asked for AA, 2026-11-10).
const LIGHT = { name: palette.Primary[800], block: palette.Primary[600] }
const DARK = { name: palette.Primary[100], block: palette.Primary[400] }
const REST = 12
const HOVER = 18

const block = (color: string, percent: number): string =>
  `color-mix(in srgb, ${color} ${String(percent)}%, transparent)`

/** The pill of a mention: « @room », a name in the composer. */
export const mentionPill = (theme: Theme): object => ({
  color: LIGHT.name,
  fontWeight: 600,
  textDecoration: 'none',
  backgroundColor: block(LIGHT.block, REST),
  borderRadius: '4px',
  px: '2px',
  // A long name over several lines: each line a pill of its own, rounded
  WebkitBoxDecorationBreak: 'clone',
  boxDecorationBreak: 'clone',
  ...theme.applyStyles('dark', {
    color: DARK.name,
    backgroundColor: block(DARK.block, REST)
  })
})

/** The pill of a mention that opens a person or a room: stronger on hover. */
export const mentionLink = (theme: Theme): object => ({
  ...mentionPill(theme),
  [CAN_HOVER]: {
    '&:hover': {
      backgroundColor: block(LIGHT.block, HOVER),
      textDecoration: 'none',
      ...theme.applyStyles('dark', {
        backgroundColor: block(DARK.block, HOVER)
      })
    }
  }
})
