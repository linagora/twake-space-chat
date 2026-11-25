// Local design system: a dialog whose one long list scrolls by itself. The
// paper of MUI scrolls too (`overflow-y: auto`): left so, the title and the
// list scroll together, or both zones scroll. The paper is clipped instead,
// and the content, capped in height, is the only scroll zone; the title bar
// above it stays in view. Candidate for twake-ui.
import { type ComponentProps, type ReactElement } from 'react'

import { Dialog } from '@linagora/twake-mui'

export function ListDialog({
  paperTestId,
  ...props
}: ComponentProps<typeof Dialog> & {
  /** The test id of the paper, the element of role `dialog`. */
  paperTestId?: string
}): ReactElement {
  return (
    <Dialog
      data-testid="list-dialog"
      {...props}
      slotProps={{
        paper: {
          // Not in the types of the slot, passed to the element all the same
          ...({ 'data-testid': paperTestId } as object),
          sx: {
            overflowY: 'hidden',
            '& .MuiDialogContent-root': {
              // The rest of the paper is the title bar and the margins
              maxHeight: 'min(60vh, 480px)',
              overflowY: 'auto'
            }
          }
        }
      }}
    />
  )
}
