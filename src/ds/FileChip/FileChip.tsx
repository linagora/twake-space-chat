// Local design system: a file of a message as a chip, spaced from the words
// above it, if any. Candidate for twake-ui.
import { type ReactElement } from 'react'

import { Box, Chip, Tooltip } from '@linagora/twake-mui'

import { oneLine } from '../text'

export interface FileChipProps {
  icon: ReactElement
  /** « report.pdf ». */
  label: string
  /** « 12 kB », after the name, always in view. */
  size?: string
  /** What a press does: « Download report.pdf ». */
  action: string
  /** Words of the message above it: it keeps its distance from them. */
  isBelowText: boolean
  onClick: () => void
}

/** The end of a name kept in view: its extension and version tell files apart. */
const KEPT_END = 8

/**
 * A file of a message as a chip: its name, then its size. A long name is cut
 * in its middle, `IMG_2025…_v12.HEIC · 4.2 MB`: the start gives way under an
 * ellipsis, the last characters and the size stay (Dxxx).
 *
 * Used by: MessageItem.
 */
export function FileChip({
  icon,
  label,
  size,
  action,
  isBelowText,
  onClick
}: FileChipProps): ReactElement {
  // By code point: an emoji at the cut is never split in two
  const letters = Array.from(label)
  const start = letters.slice(0, -KEPT_END).join('')
  const end = letters.slice(-KEPT_END).join('')
  const text = size === undefined ? label : `${label} · ${size}`
  return (
    <Tooltip title={action} describeChild>
      <Chip
        sx={isBelowText ? { mt: 1 } : undefined}
        icon={icon}
        // The whole name and size, never two pieces read apart
        aria-label={text}
        label={
          <Box component="span" sx={{ display: 'flex', minWidth: 0 }}>
            <Box component="span" sx={{ minWidth: 0, ...oneLine }}>
              {start}
            </Box>
            <Box component="span" sx={{ flexShrink: 0, whiteSpace: 'pre' }}>
              {size === undefined ? end : `${end} · ${size}`}
            </Box>
          </Box>
        }
        onClick={onClick}
      />
    </Tooltip>
  )
}
