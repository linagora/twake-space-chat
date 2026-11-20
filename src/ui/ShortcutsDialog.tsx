import { useId, type ReactElement } from 'react'

import { Dialog, DialogContent, Typography } from '@linagora/twake-mui'

import { formatShortcut, SHORTCUT_ACTIONS } from '@/domain/shortcuts'
import { Kbd } from '@/ds/Kbd/Kbd'
import { Stack } from '@/ds/Stack/Stack'
import { IS_MAC } from '@/ds/platform'

import { ClosableDialogTitle } from './ClosableDialogTitle'
import { useKeyboardLayout } from './keyboardLayout'
import { useShortcuts } from './shortcutPreferences'
import { useI18n } from './useI18n'

/** A key no setting changes, with or without Shift, and what it does. */
const fixed = (
  code: string,
  label: string,
  shift = false
): [string, string] => [
  formatShortcut({ code, mod: false, alt: false, shift }, IS_MAC),
  label
]

/**
 * The keys the app really handles (D379): first the five of Settings ›
 * Shortcuts, as the user set them (read from the store with
 * useSyncExternalStore) and printed as the user's keyboard prints them
 * (useKeyboardLayout), then the fixed ones: F6 and Shift+F6 in ChatShell,
 * Enter in the Composer, Escape. All are written by `formatShortcut`: the
 * words of the platform (⇧ on a Mac, Shift elsewhere), as in the Settings.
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
  const layout = useKeyboardLayout()
  const rows: [string, string][] = [
    ...SHORTCUT_ACTIONS.map((action): [string, string] => [
      formatShortcut(shortcuts[action], IS_MAC, layout),
      t(`shortcuts.${action}`)
    ]),
    fixed('F6', t('help.regionNext')),
    fixed('F6', t('help.regionPrevious'), true),
    fixed('Enter', t('help.send')),
    fixed('Enter', t('help.newline'), true),
    fixed('ArrowUp', t('help.editLast')),
    fixed('Escape', t('help.escape'))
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
                <Kbd>{keys}</Kbd>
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
