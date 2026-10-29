import { useEffect, useState, type ReactElement, type ReactNode } from 'react'

import { Button, Typography } from '@linagora/twake-mui'

import { type EmojiCatalog } from '@/domain/emojiCatalog'
import { EmojiPicker } from '@/ds/EmojiPicker/EmojiPicker'
import { Stack } from '@/ds/Stack/Stack'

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
  const [catalog, setCatalog] = useState<EmojiCatalog | null>(null)
  const [isFailed, setIsFailed] = useState(false)
  useEffect(() => {
    const live = { current: true }
    void (async () => {
      try {
        const loaded = await loadEmojiCatalog(lang)
        if (live.current) setCatalog(loaded)
      } catch {
        // Without the data the picker keeps the recent emojis, and says so: a
        // tab opened before a release asks for a file that is gone
        if (live.current) setIsFailed(true)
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
        ...(recent.length > 0
          ? [{ label: t('emoji.recent'), emojis: recent }]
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
      footer={
        <>
          {isFailed ? (
            <Stack
              direction="row"
              wrap
              align="center"
              gap={1}
              padding={1}
              data-testid="emoji-load-failed"
            >
              <Typography variant="body2" color="text.secondary" role="status">
                {t('emoji.failed')}
              </Typography>
              <Button
                size="small"
                data-testid="emoji-reload"
                onClick={() => {
                  window.location.reload()
                }}
              >
                {t('emoji.reload')}
              </Button>
            </Stack>
          ) : null}
          {footer}
        </>
      }
      onPick={emoji => {
        rememberEmoji(emoji)
        onPick(emoji)
      }}
    />
  )
}
