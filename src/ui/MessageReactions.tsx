import { useState, type ReactElement } from 'react'

import { type Message } from '@/domain/message'
import { ReactionChips } from '@/ds/ReactionChips/ReactionChips'
import { useOpenedOnce } from '@/ds/useOpenedOnce'

import { ReactionPickerPopover } from './ReactionPickerPopover'
import { useDisplayPreferences } from './displayPreferences'
import { rememberEmoji } from './recentEmojis'
import { useI18n } from './useI18n'

/**
 * The reaction pills of a message, and in « All on the left » (flat) the
 * « Add a reaction » button after them with its emoji picker.
 *
 * How it works: maps the reactions to chips; the flat button sets an anchor
 * (`useState`), and the picker is built on the first open only
 * (`useOpenedOnce`), so a message nobody reacts to never loads it.
 *
 * Used by: MessageItem (bubble and flat row), ImageAlbum (tile of an album).
 *
 * @param reactions - the reactions of the message, never empty
 * @param onReact - toggles a reaction, or adds the emoji picked
 */
export function MessageReactions({
  reactions,
  onReact
}: {
  reactions: Message['reactions']
  /** Absent: the reactions show, nothing can be added or toggled (D945). */
  onReact?: (emoji: string) => void
}): ReactElement {
  const { t } = useI18n()
  const { bubbleAlign } = useDisplayPreferences()
  // The toolbar has its own picker, which may not be mounted when this one is
  // pressed (no hover)
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const isPickerBuilt = useOpenedOnce(anchor !== null)
  return (
    <>
      <ReactionChips
        reactions={reactions.map(reaction => ({
          key: reaction.key,
          count: reaction.count,
          isOwn: reaction.ownReactionId !== null,
          label: t('chat.reaction', {
            emoji: reaction.key,
            smart_count: reaction.count
          }),
          reactors: reaction.senders.map(sender => ({
            id: sender.userId ?? sender.name,
            name: sender.name
          }))
        }))}
        onToggle={emoji => onReact?.(emoji)}
        isFlat={bubbleAlign === 'left'}
        addLabel={t('chat.addReaction')}
        onAdd={onReact ? setAnchor : undefined}
      />
      {isPickerBuilt ? (
        <ReactionPickerPopover
          anchor={anchor}
          side="left"
          onClose={() => {
            setAnchor(null)
          }}
          onPick={emoji => {
            setAnchor(null)
            rememberEmoji(emoji)
            onReact?.(emoji)
          }}
        />
      ) : null}
    </>
  )
}
