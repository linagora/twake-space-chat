import { type ReactElement } from 'react'

import { Popover } from '@linagora/twake-mui'

import { EASE_OUT, MENU_TIMEOUT } from '@/ds/motion'

import { EmojiPickerPanel } from './lazyPanels'
import { readRecentEmojis } from './recentEmojis'
import { useI18n } from './useI18n'

/**
 * The emoji picker that reacts to a message, in a popover over its anchor.
 *
 * How it works: a MUI `Popover` open while `anchor` is set, holding the lazy
 * emoji panel; the caller owns the anchor (`useState`) and does the reaction.
 *
 * Used by: MessageToolbarFor (the chevron of the quick reactions), and
 * MessageItem (« Add a reaction » after the pills of a flat row).
 *
 * @param anchor - the element the picker opens over; null keeps it closed
 * @param onPick - receives the emoji picked; the caller closes and reacts
 * @param disableRestoreFocus - after a mouse open, the focus is not given back
 */
export function ReactionPickerPopover({
  anchor,
  onClose,
  onPick,
  disableRestoreFocus
}: {
  anchor: HTMLElement | null
  onClose: () => void
  onPick: (emoji: string) => void
  disableRestoreFocus?: boolean
}): ReactElement {
  const { t } = useI18n()
  return (
    <Popover
      anchorEl={anchor}
      open={anchor !== null}
      disableRestoreFocus={disableRestoreFocus}
      anchorOrigin={{ vertical: 'top', horizontal: 'right' }}
      transformOrigin={{ vertical: 'bottom', horizontal: 'right' }}
      onClose={onClose}
      // Opened tens of times a day: quick in, out at once (D633)
      transitionDuration={MENU_TIMEOUT}
      slotProps={{
        transition: {
          easing: EASE_OUT,
          // The search field has the keyboard as soon as it opens: what
          // is typed at once lands in it. A picker whose chunk comes
          // later focuses it as it mounts (`autoFocus`)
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
