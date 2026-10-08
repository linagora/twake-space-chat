import { type InputMethod } from '@/application/analytics/events'
import { type Analytics } from '@/application/ports/Analytics'
import { type AssistantSuggestions } from '@/application/ports/AssistantSuggestions'
import { type Result } from '@/domain/result'

import { tracked } from './tracked'

export type FetchAssistantSuggestions = () => Promise<boolean | null>

export function makeFetchAssistantSuggestions(deps: {
  assistantSuggestions: AssistantSuggestions
}): FetchAssistantSuggestions {
  return () => deps.assistantSuggestions.fetch()
}

export type SetAssistantSuggestions = (
  enabled: boolean,
  input: InputMethod
) => Promise<Result<'request_failed'>>

/**
 * The user turns the suggestions of the assistant on or off (D138): off, it
 * reads none of their messages in channels and offers them nothing.
 */
export function makeSetAssistantSuggestions(deps: {
  assistantSuggestions: AssistantSuggestions
  analytics: Analytics
}): SetAssistantSuggestions {
  const { assistantSuggestions, analytics } = deps

  return (enabled, input) =>
    tracked(
      analytics,
      { name: 'assistant_suggestions_changed', enabled, input },
      () => assistantSuggestions.save(enabled),
      errorCode => ({ name: 'assistant_suggestions_failed', errorCode })
    )
}
