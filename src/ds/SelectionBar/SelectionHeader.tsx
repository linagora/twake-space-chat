// Local design system: the selection of messages in the floating header of a
// room, in place of the room: a cross and the count on the left, the actions
// in the glass pill on the right. Candidate for twake-ui.
import { type ReactElement, type ReactNode, type Ref } from 'react'

import { Cross, Icon } from '@linagora/twake-icons'
import { Box } from '@linagora/twake-mui'

import { IconAction } from '@/ds/IconAction/IconAction'
import { ActionPill } from '@/ds/PaneHeader/ActionPill'
import { PaneHeader } from '@/ds/PaneHeader/PaneHeader'

import { claimsEscape } from '../escapeKey'
import { arriving } from '../motion'

/**
 * The header of a room while messages are ticked. One toolbar holds the
 * cross, the count and the pill of actions; the header keeps its height, its
 * transparency and its place (floating inside Twake Space), so nothing jumps.
 *
 * Used by: MessageSelectionBar (the room).
 */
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
  /** Names the toolbar for screen readers. */
  label: string
  /** « 3 messages selected », « 5 files ». */
  count: string
  closeLabel: string
  onClose: () => void
  /** Inside Twake Space the header floats at the top right. */
  isFloating: boolean
  /** The actions, buttons that take the colours of the theme. */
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
          // Escape leaves the mode, from anywhere on the page (the listener
          // of the caller): whatever else would close on it waits
          {...claimsEscape}
          sx={{
            flex: 1,
            minWidth: 0,
            display: 'flex',
            alignItems: 'center',
            gap: 1,
            '&:focus': { outline: 'none' },
            // The room header arrives as the room did: it does not pop (D34)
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
