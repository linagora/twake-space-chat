import { type Result } from '@/domain/result'

export interface AssistantSuggestions {
  fetch(): Promise<boolean | null>
  save(enabled: boolean): Promise<Result<'request_failed'>>
}
