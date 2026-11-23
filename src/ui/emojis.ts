import {
  buildEmojiCatalog,
  type EmojiCatalog,
  type RawEmoji
} from '@/domain/emojiCatalog'
import { matchEmojis } from '@/domain/emojiShortcode'
import { type ComposerSuggestion } from '@/ds/Composer/Composer'

import { isDrawable } from './emojiSupport'

/** The emojis offered after « :sm » in the composer: 😄 :smile:… */
export function emojiSuggestions(query: string): ComposerSuggestion[] {
  return matchEmojis(query, isDrawable).map(({ shortcode, emoji }) => ({
    id: shortcode,
    label: `:${shortcode}:`,
    avatar: emoji,
    insert: emoji
  }))
}

// The names and tags of the emojis in each language of the app (emojibase,
// CLDR): one chunk each, loaded when a picker opens first.
const english = (): Promise<{ default: unknown }> =>
  import('emojibase-data/en/compact.json')
const DATA: Record<string, () => Promise<{ default: unknown }>> = {
  en: english,
  fr: () => import('emojibase-data/fr/compact.json'),
  de: () => import('emojibase-data/de/compact.json'),
  es: () => import('emojibase-data/es/compact.json'),
  it: () => import('emojibase-data/it/compact.json'),
  ru: () => import('emojibase-data/ru/compact.json'),
  vi: () => import('emojibase-data/vi/compact.json')
}

const loaded = new Map<string, Promise<EmojiCatalog>>()

/**
 * The catalog of the language (`fr-FR`: `fr`; unknown: English).
 *
 * How it works: the promise of each language is kept, so that its chunk is
 * fetched and its catalog built once, also when asked twice before it
 * arrives. A fetch that fails is forgotten: the next call fetches again.
 *
 * Used by: EmojiPickerPanel, prefetchPanels (lazyPanels).
 */
export function loadEmojiCatalog(lang: string): Promise<EmojiCatalog> {
  const code = lang.slice(0, 2).toLowerCase()
  const key = code in DATA ? code : 'en'
  let catalog = loaded.get(key)
  if (!catalog) {
    catalog = (DATA[key] ?? english)().then(
      module =>
        buildEmojiCatalog(
          (module.default as RawEmoji[]).filter(({ unicode }) =>
            isDrawable(unicode)
          )
        ),
      (error: unknown) => {
        // Offline when the picker opened: without this the rejection would
        // be served until a reload
        loaded.delete(key)
        throw error
      }
    )
    loaded.set(key, catalog)
  }
  return catalog
}
