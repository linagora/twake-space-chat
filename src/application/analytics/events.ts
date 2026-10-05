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
