import { type ReactElement, type ReactNode, type Ref } from 'react'

import { Cross, Icon } from '@linagora/twake-icons'
import { Box } from '@linagora/twake-mui'

import { IconAction } from '@/ds/IconAction/IconAction'
import { ActionPill } from '@/ds/PaneHeader/ActionPill'
import { PaneHeader } from '@/ds/PaneHeader/PaneHeader'

import { claimsEscape } from '../escapeKey'
import { arriving } from '../motion'

export function SelectionHeader({
  barRef,
  label,
  count,
  closeLabel,
  onClose,
  isFloating,
  children,
  'data-testid': testId
}: {
  barRef?: Ref<HTMLDivElement>
  label: string
  count: string
  closeLabel: string
  onClose: () => void
  isFloating: boolean
  children: ReactNode
  'data-testid'?: string
}): ReactElement {
  return (
    <PaneHeader
      title={count}
      isTransparent
      isFloating={isFloating}
      bar={
        <Box
          ref={barRef}
          role="toolbar"
          aria-label={label}
          tabIndex={-1}
          data-testid={testId}
          {...claimsEscape}
          sx={{
            flex: 1,
            minWidth: 0,
            display: 'flex',
            alignItems: 'center',
            gap: 1,
            '&:focus': { outline: 'none' },
            ...arriving('translateY(-4px)', 150)
          }}
        >
          <IconAction
            sx={{ flexShrink: 0 }}
            size="small"
            label={closeLabel}
            data-testid="bulk-cancel"
            onClick={onClose}
          >
            <Icon icon={Cross} size={20} />
          </IconAction>
          <Box
            component="span"
            role="status"
            data-testid="message-selection-count"
            sx={{
              mr: 'auto',
              minWidth: 0,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
              typography: 'h5'
            }}
          >
            {count}
          </Box>
          <Box sx={{ flexShrink: 0, display: 'flex' }}>
            <ActionPill>{children}</ActionPill>
          </Box>
        </Box>
      }
    />
  )
}
