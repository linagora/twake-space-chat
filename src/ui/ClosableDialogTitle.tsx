import { type ReactElement, type ReactNode } from 'react'

import { Cross, Icon } from '@linagora/twake-icons'
import { DialogTitle } from '@linagora/twake-mui'

import { DialogTitleBar } from '@/ds/DialogTitleBar/DialogTitleBar'
import { IconAction } from '@/ds/IconAction/IconAction'
import { Stack } from '@/ds/Stack/Stack'

import { useI18n } from './useI18n'

/**
 * Focuses the heading once, as it is mounted: a ref callback of the module,
 * so React calls it on mount alone, never at a re-render (an inline one would
 * take the focus back from the switch just clicked). Inside the dialog, the
 * focus trap of MUI leaves it there.
 */
const focusOnMount = (heading: HTMLHeadingElement | null): void => {
  heading?.focus({ preventScroll: true })
}

/**
 * The title of a dialog with the X in its top-right corner (Swann, review
 * V4): the one way to close, so the footer holds the action alone. The
 * button sits beside the heading, not in it, so the heading names the dialog.
 * `focusesTitle`: a new view focuses its title (AGENTS.md, Accessibility).
 */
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
