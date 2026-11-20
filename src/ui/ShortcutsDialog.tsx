import { useId, type ReactElement } from 'react'

import { Dialog, DialogContent, Typography } from '@linagora/twake-mui'

import { formatShortcut, SHORTCUT_ACTIONS } from '@/domain/shortcuts'
import { Stack } from '@/ds/Stack/Stack'
import { IS_MAC } from '@/ds/platform'

import { ClosableDialogTitle } from './ClosableDialogTitle'
import { useShortcuts } from './shortcutPreferences'
import { useI18n } from './useI18n'

/**
 * The keys the app really handles (D379): first the five of Settings ›
 * Shortcuts, as the user set them (read from the store with
 * useSyncExternalStore), then the fixed ones: F6 and Shift+F6 in ChatShell,
 * Enter in the Composer, Escape.
 *
 * Used by: the Help menu (AppFrame) and QuickSwitcher.
 */
export function ShortcutsDialog({
  onClose
}: {
  onClose: () => void
}): ReactElement {
  const { t } = useI18n()
  const titleId = useId()
  const shortcuts = useShortcuts()
  const rows: [string, string][] = [
    ...SHORTCUT_ACTIONS.map((action): [string, string] => [
      formatShortcut(shortcuts[action], IS_MAC),
      t(`shortcuts.${action}`)
    ]),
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
            <Stack key={label} direction="row" gap={2}>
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
