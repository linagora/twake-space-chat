import { matchEmojis } from '@/domain/emojiShortcode'
import { type ComposerSuggestion } from '@/ds/Composer/Composer'
import { type EmojiCategory } from '@/ds/EmojiPicker/EmojiPicker'

import { type Translate } from './useI18n'

// ponytail: 64 common emojis; a searchable full set (Unicode data) when users
// ask for one
// prettier-ignore
const CATEGORIES: readonly { id: string; emojis: readonly string[] }[] = [
  {
    id: 'smileys',
    emojis: [
      '😀', '😁', '😂', '🤣', '😊', '😍', '😘', '😎',
      '🤔', '🙄', '😅', '😉', '😮', '😢', '😭', '😡',
      '🥳', '😴', '🤯', '😬', '🙃', '😇', '🤗', '🫡'
    ]
  },
  {
    id: 'gestures',
    emojis: [
      '👍', '👎', '👏', '🙌', '🙏', '💪', '👋', '🤝',
      '✌️', '🤞', '👌', '👀', '🫶', '☝️', '🤷', '🙋'
    ]
  },
  {
    id: 'symbols',
    emojis: [
      '❤️', '🧡', '💛', '💚', '💙', '💜', '🔥', '✨',
      '🎉', '✅', '❌', '⚠️', '💯', '⭐', '🚀', '💡',
      '📌', '📎', '📅', '☕', '🍕', '🏆', '🐛', '🔒'
    ]
  }
]

/** The emojis offered after « :sm » in the composer: 😄 :smile:… */
export function emojiSuggestions(query: string): ComposerSuggestion[] {
  return matchEmojis(query).map(({ shortcode, emoji }) => ({
    id: shortcode,
    label: `:${shortcode}:`,
    avatar: emoji,
    insert: emoji
  }))
}

/** `recent`: the emojis used lately, shown first when there are some. */
export function emojiCategories(
  t: Translate,
  recent: readonly string[] = []
): EmojiCategory[] {
  return [
    ...(recent.length > 0
      ? [{ label: t('emoji.recent'), emojis: recent }]
      : []),
    ...CATEGORIES.map(category => ({
      label: t(`emoji.${category.id}`),
      emojis: category.emojis
    }))
  ]
}
