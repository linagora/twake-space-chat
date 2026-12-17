import { type Mention } from '@/domain/mention'
import { pickedName, type ComposerSuggestion } from '@/ds/Composer/Composer'

export function pickedMentions(
  picked: readonly ComposerSuggestion[]
): Mention[] {
  return picked.map(suggestion => ({
    userId: suggestion.id,
    name: pickedName(suggestion)
  }))
}
