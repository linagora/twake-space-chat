// The small buttons of the row under the text of the composer: 32 px, every icon 20 px,
// as the classic toolbar (Clément, 2026-11-14; 24 was too big, were 26 and 16 before).
import { pressable } from '../motion'

export const ROW_BUTTON = 32
export const ROW_ICON = 20
// Optical size: the Scribe sparkle looks bigger than the other glyphs at 20 (Clément, 2026-11-14).
export const SCRIBE_ICON = 19
export const rowButtonSx = {
  width: ROW_BUTTON,
  height: ROW_BUTTON,
  flex: 'none',
  ...pressable
} as const
