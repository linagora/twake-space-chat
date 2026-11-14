// The small buttons of the row under the text of the composer: 32 px, their icons 24 px
// like the other icons of the app (Clément, 2026-11-14; were 26 and 16).
import { pressable } from '../motion'

export const ROW_BUTTON = 32
export const ROW_ICON = 24
export const rowButtonSx = {
  width: ROW_BUTTON,
  height: ROW_BUTTON,
  flex: 'none',
  ...pressable
} as const
