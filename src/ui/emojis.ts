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

export function emojiCategories(t: Translate): EmojiCategory[] {
  return CATEGORIES.map(category => ({
    label: t(`emoji.${category.id}`),
    emojis: category.emojis
  }))
}
