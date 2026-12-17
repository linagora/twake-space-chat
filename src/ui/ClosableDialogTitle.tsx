import { type ReactElement, type ReactNode } from 'react'

import { Cross, Icon } from '@linagora/twake-icons'
import { DialogTitle } from '@linagora/twake-mui'

import { DialogTitleBar } from '@/ds/DialogTitleBar/DialogTitleBar'
import { IconAction } from '@/ds/IconAction/IconAction'
import { Stack } from '@/ds/Stack/Stack'

import { useI18n } from './useI18n'

const focusOnMount = (heading: HTMLHeadingElement | null): void => {
  heading?.focus({ preventScroll: true })
}

export function ClosableDialogTitle({
  id,
  focusesTitle = false,
  onClose,
  children
}: {
  id: string
  focusesTitle?: boolean
  onClose: () => void
  children: ReactNode
}): ReactElement {
  const { t } = useI18n()
  return (
    <DialogTitleBar>
      <Stack grow>
        <DialogTitle
          id={id}
          ref={focusesTitle ? focusOnMount : undefined}
          tabIndex={focusesTitle ? -1 : undefined}
        >
          {children}
        </DialogTitle>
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
