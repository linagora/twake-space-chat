import { useId, type ReactElement } from 'react'

import { Dialog, DialogContent, Typography } from '@linagora/twake-mui'

import { Stack } from '@/ds/Stack/Stack'

import { ClosableDialogTitle } from './ClosableDialogTitle'
import { useI18n } from './useI18n'

/** The keys the app really handles (D379): F6 and Shift+F6 in ChatShell, Ctrl or ⌘ K in QuickSwitcher, Enter in the Composer. */
export function ShortcutsDialog({
  onClose
}: {
  onClose: () => void
}): ReactElement {
  const { t } = useI18n()
  const titleId = useId()
  const rows: [string, string][] = [
    [`${t('help.modKey')} + K`, t('help.search')],
    ['F6', t('help.regionNext')],
    ['Shift + F6', t('help.regionPrevious')],
    ['Enter', t('help.send')],
    ['Shift + Enter', t('help.newline')],
    ['↑', t('help.editLast')],
    ['Esc', t('help.escape')]
  ]
  return (
    <Dialog
      data-testid="shortcuts-dialog"
      open
      size="small"
      aria-labelledby={titleId}
      onClose={onClose}
    >
      <ClosableDialogTitle id={titleId} onClose={onClose}>
        {t('help.shortcuts')}
      </ClosableDialogTitle>
      <DialogContent>
        <Stack data-testid="shortcuts-list" component="dl" gap={1}>
          {rows.map(([keys, label]) => (
            <Stack key={keys} direction="row" gap={2}>
              <Typography component="dt" variant="body2">
                <kbd>{keys}</kbd>
              </Typography>
              <Typography component="dd" variant="body2">
                {label}
              </Typography>
            </Stack>
          ))}
        </Stack>
      </DialogContent>
    </Dialog>
  )
}
