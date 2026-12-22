import { type ReactElement } from 'react'

import { Chip, Tooltip } from '@linagora/twake-mui'

import { FileNameCut } from '../MiddleCut/MiddleCut'

export interface FileChipProps {
  icon: ReactElement
  label: string
  size?: string
  action: string
  isBelowText: boolean
  onClick: () => void
}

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
