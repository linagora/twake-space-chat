import { useState, type ReactElement } from 'react'

import { FilterChips } from '@/ds/FilterChips/FilterChips'

import { EmojiPickerPanel } from './EmojiPickerPanel'
import { type useGifPicker } from './useGifPicker'
import { useI18n } from './useI18n'

/**
 * The picker of the composer (Dxxx): emojis, and GIFs when the room has them,
 * in one panel; the tabs are under it. Without GIFs there are no tabs.
 */
export function ComposerPicker({
  gif,
  onPick,
  close
}: {
  gif: ReturnType<typeof useGifPicker>['tab']
  onPick: (emoji: string) => void
  close: () => void
}): ReactElement {
  const { t } = useI18n()
  const [tab, setTab] = useState<'emoji' | 'gif'>('emoji')
  const footer = gif ? (
    <FilterChips
      label={t('emoji.tabs')}
      data-testid="picker-tab"
      value={tab}
      options={[
        { value: 'emoji', label: t('emoji.tab') },
        { value: 'gif', label: gif.label }
      ]}
      onChange={next => {
        if (next === 'gif') gif.onSelect()
        setTab(next)
      }}
    />
  ) : undefined
  return gif && tab === 'gif' ? (
    gif.panel(footer, close)
  ) : (
    <EmojiPickerPanel
      label={t('emoji.picker')}
      labelFor={emoji => t('emoji.insertOne', { emoji })}
      onPick={onPick}
      footer={footer}
    />
  )
}
