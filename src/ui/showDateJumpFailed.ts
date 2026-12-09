import { describeError } from './describeError'
import { showToast } from './toasts'
import { type Translate } from './useI18n'

/**
 * The toast of a jump to a date that failed (an error: it stays until closed).
 *
 * Used by: ChatPane (`onDateJumpFailed` of useTimelineHistory).
 */
export function showDateJumpFailed(t: Translate): void {
  showToast({
    message: describeError(t, 'request_failed'),
    isError: true,
    testId: 'date-jump-failed'
  })
}
