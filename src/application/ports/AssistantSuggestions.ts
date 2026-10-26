import { type Result } from '@/domain/result'

/**
 * Whether the assistant reads the messages of the user in channels and offers
 * them actions (D74), as the harness serves them (D139).
 */
export interface AssistantSuggestions {
  /** Null when the harness gives no answer: the switch is not shown. */
  fetch(): Promise<boolean | null>
  save(enabled: boolean): Promise<Result<'request_failed'>>
}
