import { Button } from '@linagora/twake-mui'

import { showToast } from './toasts'
import { type Translate } from './useI18n'

const SAVED_TOAST_MS = 8000

export function showSavedToDrive(
  fileId: string | null,
  t: Translate,
  onOrganize: (fileId: string) => void
): void {
  showToast({
    message: t('chat.savedToDrive'),
    testId: 'message-notice',
    autoHideMs: SAVED_TOAST_MS,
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
