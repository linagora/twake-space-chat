// Local design system: a file of a message as a chip, spaced from the words
// above it, if any. Candidate for twake-ui.
import { type ReactElement } from 'react'

import { Chip, Tooltip } from '@linagora/twake-mui'

import { FileNameCut } from '../MiddleCut/MiddleCut'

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

/**
 * A file of a message as a chip: its name, then its size. A long name is cut
 * in its middle, `IMG_2025…_v12.HEIC · 4.2 MB`: the start gives way under an
 * ellipsis, the last characters and the size stay (D632).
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
  const text = size === undefined ? label : `${label} · ${size}`
  return (
    <Tooltip title={action} describeChild>
      <Chip
        sx={isBelowText ? { mt: 1 } : undefined}
        icon={icon}
        data-testid="file-chip"
        // The whole name and size, never two pieces read apart
        aria-label={text}
        label={
          <FileNameCut
            name={label}
            after={size === undefined ? '' : ` · ${size}`}
          />
        }
        onClick={onClick}
      />
    </Tooltip>
  )
}
