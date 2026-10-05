/** How the user triggered the action. */
export type InputMethod = 'pointer' | 'keyboard' | 'touch'

/**
 * Catalogue of the product analytics events (twake-react-app §12). Names are
 * `<object>_<action>` in the past tense. Properties are ids, counts, enums
 * and booleans: never content, never personal data.
 */
export type AnalyticsEvent =
  | { name: 'room_marked_read'; roomId: string; input: InputMethod }
  | { name: 'room_marked_read_succeeded'; roomId: string; receiptCount: number }
  | { name: 'room_marked_read_failed'; roomId: string; errorCode: string }
  | { name: 'message_sent'; roomId: string; input: InputMethod }
  | { name: 'message_send_succeeded'; roomId: string }
  | { name: 'message_send_failed'; roomId: string; errorCode: string }
  | {
      name: 'device_verification_submitted'
      method: 'recovery_key'
      input: InputMethod
    }
  | { name: 'device_verification_succeeded'; method: 'recovery_key' }
  | {
      name: 'device_verification_failed'
      method: 'recovery_key'
      errorCode: string
    }
  | { name: 'history_restore_requested'; input: InputMethod }
  | { name: 'history_restore_succeeded' }
  | { name: 'history_restore_failed'; errorCode: string }
  | { name: 'older_messages_requested'; roomId: string; input: InputMethod }
  | { name: 'older_messages_loaded'; roomId: string }
  | { name: 'older_messages_failed'; roomId: string; errorCode: string }
  | { name: 'recovery_setup_requested'; input: InputMethod }
  | { name: 'recovery_setup_succeeded' }
  | { name: 'recovery_setup_failed'; errorCode: string }
