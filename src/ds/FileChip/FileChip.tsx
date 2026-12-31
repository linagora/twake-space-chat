import { type ReactElement } from 'react'

import { Download, Icon } from '@linagora/twake-icons'
import { Box, Chip, Tooltip } from '@linagora/twake-mui'

import { FileNameCut } from '../MiddleCut/MiddleCut'

export interface FileChipProps {
  icon: ReactElement
  label: string
  size?: string
  action: string
  isDownload?: boolean
  isBelowText: boolean
  onClick: () => void
}

export function FileChip({
  icon,
  label,
  size,
  action,
  isDownload = false,
  isBelowText,
  onClick
}: FileChipProps): ReactElement {
  const text = size === undefined ? label : `${label} · ${size}`
  const name = (
    <FileNameCut name={label} after={size === undefined ? '' : ` · ${size}`} />
  )
  return (
    <Tooltip title={action} describeChild>
      <Chip
        sx={isBelowText ? { mt: 1 } : undefined}
        icon={icon}
        data-testid="file-chip"
        aria-label={text}
        label={
          isDownload ? (
            <Box
              component="span"
              sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}
            >
              {name}
              <Box
                component="span"
                aria-hidden
                data-testid="file-chip-download"
                sx={{ display: 'inline-flex', flexShrink: 0 }}
              >
                <Icon icon={Download} size={14} />
              </Box>
            </Box>
          ) : (
            name
          )
        }
        onClick={onClick}
      />
    </Tooltip>
  )
}
