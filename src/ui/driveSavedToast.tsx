import { Button } from '@linagora/twake-mui'

import { type DriveFiles } from '@/application/ports/DriveFiles'

import { notifyMessageFailed } from './MessageDialogs'
import { showToast } from './toasts'
import { type Translate } from './useI18n'

/** How long « Saved to Drive » stays when left alone (WCAG 2.2.1: long enough to read and reach « Organize »). */
const SAVED_TOAST_MS = 8000

/**
 * « Organize »: opens the folder picker of Drive for the file just saved and
 * says where it went. Cancelling says nothing; a failure says the file stays
 * where it was saved.
 */
async function organize(
  driveFiles: DriveFiles,
  fileId: string,
  t: Translate
): Promise<void> {
  try {
    const moved = await driveFiles.organizeFile(fileId, t('drive.saveTo'))
    if (moved) {
      showToast({
        message: t('drive.movedTo', { name: moved.name, path: moved.path }),
        testId: 'message-notice'
      })
    }
  } catch {
    notifyMessageFailed(t('drive.moveFailed'))
  }
}

/**
 * The popup after « Save to Drive »: « Saved to Drive » with « Organize »,
 * closed by its Close button or by itself after SAVED_TOAST_MS; either way the
 * file stays in the Chat folder of Drive.
 * Used by useMessageActions.
 */
export function showSavedToDrive(
  driveFiles: DriveFiles,
  fileId: string | null,
  t: Translate,
  onOrganize: () => void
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
                onOrganize()
                void organize(driveFiles, fileId, t)
              }}
            >
              {t('drive.organize')}
            </Button>
          )
  })
}
