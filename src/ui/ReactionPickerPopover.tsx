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
 * Used by: MessageToolbarFor (the chevron of the quick reactions, top right
 * of a message), and MessageReactions (« Add a reaction » after the pills,
 * at the left of the conversation).
 *
 * @param anchor - the element the picker opens over; null keeps it closed
 * @param onPick - receives the emoji picked; the caller closes and reacts
 * @param disableRestoreFocus - after a mouse open, the focus is not given back
 * @param side - the edge of the anchor the picker lines up with: `right`
 *   (default) grows leftwards from it, `left` grows rightwards over the
 *   conversation, for an anchor at the left
 */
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
