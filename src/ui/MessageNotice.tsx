import { type ReactElement } from 'react'
import { useNavigate } from 'react-router'

import { Button, Snackbar } from '@linagora/twake-mui'

import { ToastClose } from './ToastClose'
import { useI18n } from './useI18n'

/** What the toast of the message actions says, and where its « View » leads. */
export interface Notice {
  text: string
  viewPath?: string
}

/**
 * The toast of the actions on a message: a link copied, a message saved…
 * A twake-mui Snackbar closed at will, as it may hold an error or a link to
 * copy by hand (WCAG 2.2.1). With a `viewPath` it offers « View »,
 * which closes it and navigates there (the Activity › Saved of a saved
 * message, D59).
 * Used by: useMessageActions (ChatPane, the thread windows).
 */
export function MessageNotice({
  notice,
  onClose
}: {
  notice: Notice | null
  onClose: () => void
}): ReactElement {
  const { t } = useI18n()
  const navigate = useNavigate()
  const viewPath = notice?.viewPath
  return (
    <Snackbar
      open={notice !== null}
      message={notice?.text}
      action={
        <>
          {viewPath !== undefined && (
            <Button
              size="small"
              color="inherit"
              data-testid="message-notice-view"
              onClick={() => {
                onClose()
                void navigate(viewPath)
              }}
            >
              {t('chat.viewSaved')}
            </Button>
          )}
          <ToastClose onClose={onClose} />
        </>
      }
      data-testid="message-notice"
      onClose={onClose}
    />
  )
}
