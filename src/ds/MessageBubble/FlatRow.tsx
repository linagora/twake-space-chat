// Local design system: the frame of a message in « All on the left » (Clément,
// 2026-12-04): a flat row, as in Slack and Element, with no bubble.
import { type ReactElement, type ReactNode, type RefObject } from 'react'

import { Box } from '@linagora/twake-mui'

/**
 * The frame of a flat row: the avatar column on the left, then one column
 * that holds everything else (header, quote, text, attachments, reactions,
 * footer), so that all of it starts at the same left edge.
 *
 * How it works: a flex row over the whole width. The column is the box the
 * quick reactions of the hover are drawn against (`columnRef`, the
 * `HoverReactionsHost` of `MessageBubble`), and the toolbar `slot` is
 * absolute at the top right of the row, so it adds no width.
 *
 * Used by: `MessageBubbleView`, when `isAllLeft`.
 *
 * @param check The tick of the selection mode, if any.
 * @param avatar The avatar of the first message of a group; none under it.
 * @param slot The toolbar slot, placed by the slot itself.
 * @param columnRef Receives the box of the column.
 */
export function FlatRow({
  check,
  avatar,
  slot,
  columnRef,
  avatarSize,
  children
}: {
  check: ReactNode
  avatar: ReactNode
  slot: ReactNode
  columnRef: RefObject<HTMLElement | null>
  avatarSize: number
  children: ReactNode
}): ReactElement {
  return (
    <Box
      sx={{ display: 'flex', gap: 1, minWidth: 0, alignItems: 'flex-start' }}
    >
      {check}
      <Box sx={{ width: avatarSize, flexShrink: 0 }}>{avatar}</Box>
      <Box
        ref={columnRef}
        sx={{
          position: 'relative',
          flex: '1 1 auto',
          minWidth: 0,
          display: 'flex',
          flexDirection: 'column',
          gap: 0.5
        }}
      >
        {children}
      </Box>
      {slot}
    </Box>
  )
}
