// Local design system: the frame shared by the windows that open a part of a
// message (a code block, a table): a windowed full screen with a header
// (title, the actions of the caller, Close) over the body the caller gives.
// Candidate for twake-ui.
import {
  useId,
  type KeyboardEvent,
  type ReactElement,
  type ReactNode
} from 'react'

import { Cross, Icon } from '@linagora/twake-icons'
import { Box, Dialog, Typography } from '@linagora/twake-mui'

import { IconAction } from '../IconAction/IconAction'

/**
 * The window: as wide and tall as the screen keeps it a window (full screen
 * on a phone). The test ids are `<testIdPrefix>-dialog` and
 * `<testIdPrefix>-close`. MUI's Dialog gives the focus back to the button
 * that opened it on close, and draws on the document that holds its
 * container, so inside Twake Space (SpaceOverlay, D111) on that page.
 *
 * Used by: CodeExpandDialog, TableExpandDialog.
 */
export function ExpandWindow({
  title,
  closeLabel,
  testIdPrefix,
  actions,
  onKeyDown,
  onClose,
  children
}: {
  title: string
  closeLabel: string
  testIdPrefix: string
  /** Buttons before Close, in the header. */
  actions?: ReactNode
  onKeyDown?: (event: KeyboardEvent) => void
  onClose: () => void
  children: ReactNode
}): ReactElement {
  const titleId = useId()
  return (
    <Dialog
      open
      size="full"
      onClose={onClose}
      // Spread only when given: an undefined `onKeyDown` would replace the
      // Escape handler of the Modal
      {...(onKeyDown && { onKeyDown })}
      aria-labelledby={titleId}
      data-testid={`${testIdPrefix}-dialog`}
      slotProps={{
        paper: {
          sx: { display: 'flex', flexDirection: 'column', height: '100%' }
        }
      }}
    >
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          gap: 1,
          p: 1,
          pl: 2,
          borderBottom: 1,
          borderColor: 'divider'
        }}
      >
        <Typography id={titleId} variant="subtitle1" sx={{ flex: 1 }}>
          {title}
        </Typography>
        {actions}
        <IconAction
          label={closeLabel}
          data-testid={`${testIdPrefix}-close`}
          onClick={onClose}
        >
          <Icon icon={Cross} size={20} />
        </IconAction>
      </Box>
      {children}
    </Dialog>
  )
}
