import { type Result } from '@/domain/result'

/**
 * Whether the assistant reads the messages of the user in channels and offers
 * them actions (D74), as ToM asks the harness for them (D138).
 */
export interface AssistantSuggestions {
  /** Null when ToM has no answer (no harness, bots off): the switch is not shown. */
  fetch(): Promise<boolean | null>
  save(enabled: boolean): Promise<Result<'request_failed'>>
}
