// The small buttons of the row under the text of the composer: 26 px, as in
// the Slack-like mockup of 2026-11-13; their icons are 16 px.
import { pressable } from '../motion'

export const ROW_BUTTON = 26
export const ROW_ICON = 16
export const rowButtonSx = {
  width: ROW_BUTTON,
  height: ROW_BUTTON,
  flex: 'none',
  ...pressable
} as const
