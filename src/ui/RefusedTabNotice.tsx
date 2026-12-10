import { Button } from '@linagora/twake-mui'

import { showToast } from './toasts'

/**
 * Tells, on the toast host (D636), that the browser refused the tab of
 * another Twake app, with its link one click away. The link makes the toast
 * stay until closed (WCAG 2.2.1), with its Close button.
 *
 * Used by: useScheduleMeeting, useCreateTask.
 */
export function showRefusedTab({
  message,
  openLabel,
  testId,
  linkTestId,
  url
}: {
  message: string
  openLabel: string
  testId: string
  linkTestId: string
  url: string
}): void {
  showToast({
    message,
    testId,
    action: close => (
      <Button
        component="a"
        href={url}
        target="_blank"
        rel="noopener"
        size="small"
        color="inherit"
        data-testid={linkTestId}
        onClick={close}
      >
        {openLabel}
      </Button>
    )
  })
}
