// Local design system: a mention of a person, a room or everyone, as Discord
// draws it: the name in bold, in blue, on a pale blue block, never
// underlined (Clément, 2026-11-09). A mention of the reader is orange
// (Clément, 2026-11-25). The bubbles and the composer draw it alike.
import palette from '@linagora/twake-css/palette.json'
import { darken, type Theme } from '@linagora/twake-mui'

import { CAN_HOVER } from './hover'

/** The colours of a pill, in the light and the dark scheme. */
interface Tone {
  light: { name: string; block: string }
  dark: { name: string; block: string }
}

// The block is the blue of the theme (`primary.main`: Primary 600 in light,
// 400 in dark) faded over whatever is behind, a received or an own bubble.
// The name is a step darker (light) or lighter (dark) than `primary.dark` /
// `primary.light`: those miss 4.5:1 (WCAG AA) on the own bubbles. Measured
// on received / own bubbles: light 6.1 / 5.4, dark 5.9 / 4.9; on hover
// light 5.7 / 5.0, dark 5.3 / 4.6 (Clément asked for AA, 2026-11-10).
const BLUE: Tone = {
  light: { name: palette.Primary[800], block: palette.Primary[600] },
  dark: { name: palette.Primary[100], block: palette.Primary[400] }
}

// The same for the reader, on `warning.main` (Warning 600 in light, 400 in
// dark). In light no step of Warning holds 4.5:1: 800 gives 3.8 / 3.4, 900
// is near black (15:1, brown, no longer orange); 800 darkened by 20 % keeps
// its hue (26°). Measured on received / own bubbles: light 5.6 / 4.9, dark
// (Warning 50, hue 46°) 6.1 / 5.2; on hover light 5.3 / 4.6, dark 5.4 / 4.7.
const ORANGE: Tone = {
  light: {
    name: darken(palette.Warning[800], 0.2),
    block: palette.Warning[600]
  },
  dark: { name: palette.Warning[50], block: palette.Warning[400] }
}

const REST = 12
const HOVER = 18

const block = (color: string, percent: number): string =>
  `color-mix(in srgb, ${color} ${String(percent)}%, transparent)`

/** The pill of a mention, blue: a name in the composer, a name in a bubble. */
export const mentionPill = (theme: Theme, tone: Tone = BLUE): object => ({
  color: tone.light.name,
  fontWeight: 600,
  textDecoration: 'none',
  backgroundColor: block(tone.light.block, REST),
  borderRadius: '4px',
  px: '2px',
  // « @ » before the name of a person: drawn here, so that the text (what is
  // copied, sent or edited, and the caret offsets) stays the name alone;
  // `data-mention=""` when the text starts with its own sign
  '&[data-mention="@"]::before': { content: '"@"' },
  // A long name over several lines: each line a pill of its own, rounded
  WebkitBoxDecorationBreak: 'clone',
  boxDecorationBreak: 'clone',
  ...theme.applyStyles('dark', {
    color: tone.dark.name,
    backgroundColor: block(tone.dark.block, REST)
  })
})

/** The pill of a mention that opens a person or a room: stronger on hover. */
export const mentionLink = (theme: Theme, tone: Tone = BLUE): object => ({
  ...mentionPill(theme, tone),
  [CAN_HOVER]: {
    '&:hover': {
      backgroundColor: block(tone.light.block, HOVER),
      textDecoration: 'none',
      ...theme.applyStyles('dark', {
        backgroundColor: block(tone.dark.block, HOVER)
      })
    }
  }
})

/**
 * The pill of a mention of the reader: orange, as Discord draws it.
 * Used by: RichText, on the links to the signed-in user.
 */
export const ownMentionLink = (theme: Theme): object =>
  mentionLink(theme, ORANGE)

/**
 * The pill of « @room » that opens nothing: orange, as a mention of the
 * reader, since it pings the reader too.
 * Used by: RichText, on a « @room » without a handler.
 */
export const ownMentionPill = (theme: Theme): object =>
  mentionPill(theme, ORANGE)
