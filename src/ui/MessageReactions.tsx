import { useState, type ReactElement } from 'react'

import { type Message } from '@/domain/message'
import { ReactionChips } from '@/ds/ReactionChips/ReactionChips'
import { useOpenedOnce } from '@/ds/useOpenedOnce'

import { ReactionPickerPopover } from './ReactionPickerPopover'
import { useDisplayPreferences } from './displayPreferences'
import { rememberEmoji } from './recentEmojis'
import { useI18n } from './useI18n'

export function MessageReactions({
  reactions,
  onReact
}: {
  reactions: Message['reactions']
  onReact?: (emoji: string) => void
}): ReactElement {
  const { t } = useI18n()
  const { bubbleAlign } = useDisplayPreferences()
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
