import { type ReactElement } from 'react'

import { Popover } from '@linagora/twake-mui'

import { EASE_OUT, MENU_TIMEOUT } from '@/ds/motion'

import { EmojiPickerPanel } from './lazyPanels'
import { readRecentEmojis } from './recentEmojis'
import { useI18n } from './useI18n'

export function ReactionPickerPopover({
  anchor,
  onClose,
  onPick,
  disableRestoreFocus,
  side = 'right'
}: {
  anchor: HTMLElement | null
  onClose: () => void
  onPick: (emoji: string) => void
  disableRestoreFocus?: boolean
  side?: 'left' | 'right'
}): ReactElement {
  const { t } = useI18n()
  return (
    <Popover
      anchorEl={anchor}
      open={anchor !== null}
      disableRestoreFocus={disableRestoreFocus}
      anchorOrigin={{ vertical: 'top', horizontal: side }}
      transformOrigin={{ vertical: 'bottom', horizontal: side }}
      onClose={onClose}
      transitionDuration={MENU_TIMEOUT}
      slotProps={{
        transition: {
          easing: EASE_OUT,
          onEntering: (element: HTMLElement) => {
            element.querySelector('input')?.focus()
          }
        }
      }}
    >
      <EmojiPickerPanel
        label={t('chat.moreReactions')}
        recent={readRecentEmojis()}
        labelFor={emoji => t('chat.react', { emoji })}
        onPick={onPick}
      />
    </Popover>
  )
}
