import {
  bareEmoji,
  type Message,
  type Reaction,
  type ReactionSender
} from './message'

export const PENDING_REACTION_ID = '~pending'

const withoutUser = (reaction: Reaction, userId?: string): Reaction => ({
  ...reaction,
  count: reaction.count - 1,
  ownReactionId: null,
  senders: reaction.senders.filter(sender => sender.userId !== userId)
})

const withUser = (reaction: Reaction, user: ReactionSender): Reaction => ({
  ...reaction,
  count: reaction.count + 1,
  ownReactionId: PENDING_REACTION_ID,
  senders: [...reaction.senders, user]
})

export function toggledReactions(
  reactions: readonly Reaction[],
  key: string,
  user: ReactionSender
): readonly Reaction[] {
  const spellings = reactions.filter(
    reaction => bareEmoji(reaction.key) === bareEmoji(key)
  )
  const same =
    spellings.find(reaction => reaction.ownReactionId) ?? spellings[0]
  if (!same)
    return [
      ...reactions,
      { key, count: 1, ownReactionId: PENDING_REACTION_ID, senders: [user] }
    ]
  const next = same.ownReactionId
    ? withoutUser(same, user.userId)
    : withUser(same, user)
  return next.count > 0
    ? reactions.map(reaction => (reaction === same ? next : reaction))
    : reactions.filter(reaction => reaction !== same)
}

export function withToggledReaction(
  messages: readonly Message[],
  messageId: string,
  key: string,
  user: ReactionSender
): readonly Message[] {
  return messages.map(message =>
    message.id === messageId
      ? {
          ...message,
          reactions: toggledReactions(message.reactions, key, user)
        }
      : message
  )
}
