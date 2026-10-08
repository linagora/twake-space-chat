// Local design system: a dialog with the look of the room list, 12 px
// corners, fields grey and flat as its search, a title in the weight of a
// room name rather than a page heading.
import { type ComponentProps, type ReactElement, type ReactNode } from 'react'

import { Box, Dialog } from '@linagora/twake-mui'

const FLAT_LOOK = {
  '& .MuiDialog-paper': { borderRadius: '16px' },
  '& .MuiDialogTitle-root': {
    fontSize: '1.25rem',
    fontWeight: 600,
    color: 'text.primary'
  },
  '& .MuiOutlinedInput-root': {
    borderRadius: '12px',
    backgroundColor: 'background.default'
  },
  '& .MuiOutlinedInput-root.Mui-focused': {
    backgroundColor: 'background.paper'
  },
  // The legend of a group of choices as a section title of the list
  '& legend.MuiFormLabel-root': {
    fontSize: '0.875rem',
    fontWeight: 500,
    color: 'text.secondary'
  }
}

export function FlatDialog(props: ComponentProps<typeof Dialog>): ReactElement {
  return <Dialog {...props} sx={FLAT_LOOK} />
}

/** The same flat fields in a page (a new conversation, D75). */
export function FlatFields({
  children
}: {
  children: ReactNode
}): ReactElement {
  return <Box sx={FLAT_LOOK}>{children}</Box>
}
