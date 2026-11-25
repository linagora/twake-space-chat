import {
  bareEmoji,
  type Message,
  type Reaction,
  type ReactionSender
} from './message'

/** The id of a reaction of the user the server has not given one yet. */
export const PENDING_REACTION_ID = '~pending'

/** The reaction without the user: one less, not theirs any more. */
const withoutUser = (reaction: Reaction, userId?: string): Reaction => ({
  ...reaction,
  count: reaction.count - 1,
  ownReactionId: null,
  senders: reaction.senders.filter(sender => sender.userId !== userId)
})

/** The reaction with the user: one more, theirs until the server names it. */
const withUser = (reaction: Reaction, user: ReactionSender): Reaction => ({
  ...reaction,
  count: reaction.count + 1,
  ownReactionId: PENDING_REACTION_ID,
  senders: [...reaction.senders, user]
})

/**
 * The reactions of a message once the user toggled `key`, as
 * `makeToggleReaction` decides it: the entry of that emoji, whichever way it
 * is spelled (U+FE0F), the user's own first; taken back when it is the
 * user's, else given. An entry nobody gives any more goes; a new emoji comes
 * last. What the screen shows before the server answers.
 */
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

/** The messages with `toggledReactions` applied to the one of `messageId`. */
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
