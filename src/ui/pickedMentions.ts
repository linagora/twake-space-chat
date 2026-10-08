import { type Mention } from '@/domain/mention'
import { type ComposerSuggestion } from '@/ds/Composer/Composer'

/**
 * The suggestions picked while writing, as mentions: a member (its id the
 * user id) or a room (its id the alias or room id).
 */
export function pickedMentions(
  picked: readonly ComposerSuggestion[]
): Mention[] {
  return picked.map(suggestion => ({
    userId: suggestion.id,
    // A room is shown as inserted in the text, not as listed
    name: (suggestion.insert ?? suggestion.label).trim()
  }))
}
