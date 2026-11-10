import { type Mention } from '@/domain/mention'
import { pickedName, type ComposerSuggestion } from '@/ds/Composer/Composer'

/**
 * The suggestions picked while writing, as mentions: a member (its id the
 * user id) or a room (its id the alias or room id).
 */
export function pickedMentions(
  picked: readonly ComposerSuggestion[]
): Mention[] {
  return picked.map(suggestion => ({
    userId: suggestion.id,
    name: pickedName(suggestion)
  }))
}
