import { Button } from '@linagora/twake-mui'

import { showToast } from './toasts'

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
