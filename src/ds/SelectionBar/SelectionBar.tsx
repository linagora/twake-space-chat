import { type ReactElement, type ReactNode, type Ref } from 'react'

import { Check, Cross, Icon } from '@linagora/twake-icons'
import { Box } from '@linagora/twake-mui'

import { IconAction } from '@/ds/IconAction/IconAction'

import { claimsEscape } from '../escapeKey'
import { arriving } from '../motion'

export function SelectionBar({
  barRef,
  label,
  count,
  closeLabel,
  onClose,
  children,
  'data-testid': testId
}: {
  barRef?: Ref<HTMLDivElement>
  label: string
  count: string
  closeLabel: string
  onClose: () => void
  children: ReactNode
  'data-testid'?: string
}): ReactElement {
  return (
    <Box
      ref={barRef}
      role="toolbar"
      aria-label={label}
      tabIndex={-1}
      data-testid={testId}
      {...claimsEscape}
      sx={{
        display: 'flex',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: 1,
        px: 2,
        py: 0.5,
        backgroundColor: 'grey.900',
        ...arriving('translateY(-4px)', 150),
        color: 'common.white',
        '& .MuiButton-root.Mui-disabled': { color: 'grey.500' }
      }}
    >
      <Icon icon={Check} size={18} />
      <Box
        component="span"
        role="status"
        data-testid="message-selection-count"
        sx={{ mr: 'auto' }}
      >
        {count}
      </Box>
      {children}
      <IconAction
        size="small"
        color="inherit"
        label={closeLabel}
        data-testid="bulk-cancel"
        onClick={onClose}
      >
        <Icon icon={Cross} size={16} />
      </IconAction>
    </Box>
  )
}
