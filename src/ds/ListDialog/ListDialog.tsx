import { type ComponentProps, type ReactElement } from 'react'

import { Dialog } from '@linagora/twake-mui'

export function ListDialog({
  paperTestId,
  ...props
}: ComponentProps<typeof Dialog> & {
  paperTestId?: string
}): ReactElement {
  return (
    <Dialog
      data-testid="list-dialog"
      {...props}
      slotProps={{
        paper: {
          ...({ 'data-testid': paperTestId } as object),
          sx: {
            overflowY: 'hidden',
            '& .MuiDialogContent-root': {
              maxHeight: 'min(60vh, 480px)',
              overflowY: 'auto'
            }
          }
        }
      }}
    />
  )
}
