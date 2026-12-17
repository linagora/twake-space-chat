import {
  buildEmojiCatalog,
  type EmojiCatalog,
  type RawEmoji
} from '@/domain/emojiCatalog'
import {
  buildShortcodeTable,
  matchEmojis,
  type ShortcodeTable
} from '@/domain/emojiShortcode'
import { type ComposerSuggestion } from '@/ds/Composer/Composer'

import { isDrawable } from './emojiSupport'

let shortcodes: ShortcodeTable | undefined
let shortcodesLoad: Promise<void> | undefined

interface Shortcodes {
  default: Record<string, string | string[]>
}

export function loadShortcodes(): Promise<void> {
  shortcodesLoad ??= Promise.all([
    import('emojibase-data/en/compact.json'),
    import('emojibase-data/en/shortcodes/github.json') as Promise<Shortcodes>,
    import('emojibase-data/en/shortcodes/emojibase.json') as Promise<Shortcodes>
  ]).then(
    ([compact, github, emojibase]) => {
      const emojis = (
        compact.default as (RawEmoji & { hexcode: string })[]
      ).filter(
        ({ group, unicode }) => group !== undefined && isDrawable(unicode)
      )
      shortcodes = buildShortcodeTable(
        emojis,
        github.default,
        emojibase.default
      )
      return undefined
    },
    (error: unknown) => {
      shortcodesLoad = undefined
      throw error
    }
  )
  return shortcodesLoad
}

export function emojiSuggestions(query: string): ComposerSuggestion[] {
  if (!shortcodes) loadShortcodes().catch(() => undefined)
  return matchEmojis(query, isDrawable, shortcodes).map(
    ({ shortcode, emoji }) => ({
      id: shortcode,
      label: `:${shortcode}:`,
      avatar: emoji,
      insert: emoji
    })
  )
}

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
        loaded.delete(key)
        throw error
      }
    )
    loaded.set(key, catalog)
  }
  return catalog
}
