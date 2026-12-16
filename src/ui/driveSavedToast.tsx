import { Button } from '@linagora/twake-mui'

import { showToast } from './toasts'
import { type Translate } from './useI18n'

/** How long « Saved to Drive » stays when left alone (WCAG 2.2.1: long enough to read and reach « Organize »). */
const SAVED_TOAST_MS = 8000

/**
 * The popup after « Save to Drive »: « Saved to Drive » with « Organize »,
 * closed by its Close button or by itself after SAVED_TOAST_MS; either way the
 * file stays in the Chat folder of Drive.
 * Used by useMessageActions.
 */
export function showSavedToDrive(
  fileId: string | null,
  t: Translate,
  onOrganize: (fileId: string) => void
): void {
  showToast({
    message: t('chat.savedToDrive'),
    testId: 'message-notice',
    autoHideMs: SAVED_TOAST_MS,
    // Without the id of the file there is nothing to move: no « Organize »
    action:
      fileId === null
        ? undefined
        : close => (
            <Button
              size="small"
              color="inherit"
              data-testid="message-notice-organize"
              onClick={() => {
                close()
                onOrganize(fileId)
              }}
            >
              {t('drive.organize')}
            </Button>
          )
  })
}
