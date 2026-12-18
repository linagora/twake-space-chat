import { describeError } from './describeError'
import { showToast } from './toasts'
import { type Translate } from './useI18n'

export function showDateJumpFailed(t: Translate): void {
  showToast({
    message: describeError(t, 'request_failed'),
    isError: true,
    testId: 'date-jump-failed'
  })
}
