// Local design system: the dark bar at the top of a conversation while
// messages are ticked: a check, how many, then the actions and a cross
// (Figma mockup 13). Dark in both schemes, white on it (AA). Candidate for
// twake-ui.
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
  /** Names the toolbar for screen readers. */
  label: string
  /** « 3 messages selected », « 5 files ». */
  count: string
  closeLabel: string
  onClose: () => void
  /** The actions, buttons that inherit the colour of the bar. */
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
      // Escape leaves the mode, from anywhere on the page (the listener of
      // the caller): whatever else would close on it waits for the next one
      {...claimsEscape}
      sx={{
        display: 'flex',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: 1,
        px: 2,
        py: 0.5,
        backgroundColor: 'grey.900',
        // It pushes the conversation down: it arrives rather than pops (D34)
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
