import { type ReactElement, type ReactNode } from 'react'

import { Cross, Icon } from '@linagora/twake-icons'
import { DialogTitle } from '@linagora/twake-mui'

import { DialogTitleBar } from '@/ds/DialogTitleBar/DialogTitleBar'
import { IconAction } from '@/ds/IconAction/IconAction'
import { Stack } from '@/ds/Stack/Stack'

import { useI18n } from './useI18n'

/**
 * The title of a dialog with the X in its top-right corner (Swann, review
 * V4): the one way to close, so the footer holds the action alone. The
 * button sits beside the heading, not in it, so the heading names the dialog.
 */
export function ClosableDialogTitle({
  id,
  onClose,
  children
}: {
  id: string
  onClose: () => void
  children: ReactNode
}): ReactElement {
  const { t } = useI18n()
  return (
    <DialogTitleBar>
      <Stack grow>
        <DialogTitle id={id}>{children}</DialogTitle>
      </Stack>
      <IconAction
        label={t('common.close')}
        data-testid="dialog-close"
        onClick={onClose}
      >
        <Icon icon={Cross} />
      </IconAction>
    </DialogTitleBar>
  )
}
