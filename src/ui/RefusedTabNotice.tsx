import { type ReactElement } from 'react'

import { Button, Snackbar } from '@linagora/twake-mui'

/**
 * The form of another Twake app one click away, when the browser refused the
 * tab that would have shown it.
 *
 * Used by: useScheduleMeeting, useCreateTask.
 */
export function RefusedTabNotice({
  message,
  openLabel,
  testId,
  linkTestId,
  url,
  onClose
}: {
  message: string
  openLabel: string
  testId: string
  linkTestId: string
  url: string
  onClose: () => void
}): ReactElement {
  return (
    <Snackbar
      open
      message={message}
      data-testid={testId}
      onClose={onClose}
      action={
        <Button
          component="a"
          href={url}
          target="_blank"
          rel="noopener"
          data-testid={linkTestId}
          onClick={onClose}
        >
          {openLabel}
        </Button>
      }
    />
  )
}
