import palette from '@linagora/twake-css/palette.json'
import { darken, type Theme } from '@linagora/twake-mui'

import { CAN_HOVER } from './hover'

interface Tone {
  light: { name: string; block: string }
  dark: { name: string; block: string }
}

const BLUE: Tone = {
  light: { name: palette.Primary[800], block: palette.Primary[600] },
  dark: { name: palette.Primary[100], block: palette.Primary[400] }
}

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

export const mentionPill = (theme: Theme, tone: Tone = BLUE): object => ({
  color: tone.light.name,
  fontWeight: 600,
  textDecoration: 'none',
  backgroundColor: block(tone.light.block, REST),
  borderRadius: '4px',
  px: '2px',
  '&[data-mention="@"]::before': { content: '"@"' },
  WebkitBoxDecorationBreak: 'clone',
  boxDecorationBreak: 'clone',
  ...theme.applyStyles('dark', {
    color: tone.dark.name,
    backgroundColor: block(tone.dark.block, REST)
  })
})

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

export const ownMentionLink = (theme: Theme): object =>
  mentionLink(theme, ORANGE)

export const ownMentionPill = (theme: Theme): object =>
  mentionPill(theme, ORANGE)
