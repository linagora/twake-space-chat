// Local design system: a file of a message as a chip, spaced from the words
// above it. Candidate for twake-ui.
import { type ReactElement } from 'react'

import { Chip, Tooltip } from '@linagora/twake-mui'

export interface FileChipProps {
  icon: ReactElement
  /** « report.pdf · 12 kB ». */
  label: string
  /** What a press does: « Download report.pdf ». */
  action: string
  onClick: () => void
}

export function FileChip({
  icon,
  label,
  action,
  onClick
}: FileChipProps): ReactElement {
  return (
    <Tooltip title={action} describeChild>
      <Chip sx={{ mt: 1 }} icon={icon} label={label} onClick={onClick} />
    </Tooltip>
  )
}
