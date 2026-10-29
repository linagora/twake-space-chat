import { useEffect, useState, type ReactElement, type ReactNode } from 'react'

import { type EmojiCatalog } from '@/domain/emojiCatalog'
import { EmojiPicker } from '@/ds/EmojiPicker/EmojiPicker'

import { isDrawable } from './emojiSupport'
import { loadEmojiCatalog } from './emojis'
import { readRecentEmojis, rememberEmoji } from './recentEmojis'
import { useI18n } from './useI18n'

/**
 * The emoji picker with the full set, searched by name in the language of the
 * user. The set loads when the picker opens; the recent emojis show at once and
 * every pick is remembered.
 */
export function EmojiPickerPanel({
  label,
  labelFor,
  recent = readRecentEmojis(),
  footer,
  onPick
}: {
  label: string
  labelFor: (emoji: string) => string
  recent?: readonly string[]
  footer?: ReactNode
  onPick: (emoji: string) => void
}): ReactElement {
  const { t, lang } = useI18n()
  const shown = recent.filter(isDrawable)
  const [catalog, setCatalog] = useState<EmojiCatalog | null>(null)
  useEffect(() => {
    const live = { current: true }
    void (async () => {
      try {
        const loaded = await loadEmojiCatalog(lang)
        if (live.current) setCatalog(loaded)
      } catch {
        // Without the data the picker keeps the recent emojis
      }
    })()
    return () => {
      live.current = false
    }
  }, [lang])

  return (
    <EmojiPicker
      label={label}
      categories={[
        ...(shown.length > 0
          ? [{ label: t('emoji.recent'), emojis: shown }]
          : []),
        ...(catalog?.groups ?? []).map(group => ({
          label: t(`emoji.${group.id}`),
          emojis: group.emojis
        }))
      ]}
      labelFor={labelFor}
      search={{
        label: t('emoji.search'),
        resultsLabel: t('emoji.results'),
        emptyLabel: t('emoji.none'),
        find: query => catalog?.search(query) ?? []
      }}
      footer={footer}
      onPick={emoji => {
        rememberEmoji(emoji)
        onPick(emoji)
      }}
    />
  )
}
