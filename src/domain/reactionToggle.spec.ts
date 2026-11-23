// Clément, 2026-11-23: a reaction toggled shows at once, before the server
// answers: what the screen shows is the reactions with the user's toggle.
import { aMessage } from '@/test/builders'

import { type Reaction, type ReactionSender } from './message'
import { toggledReactions, withToggledReaction } from './reactionToggle'

const ME: ReactionSender = { userId: '@me:t', name: 'Me', avatarUrl: null }
const BOB: ReactionSender = { userId: '@bob:t', name: 'Bob', avatarUrl: null }
const CAROL: ReactionSender = {
  userId: '@carol:t',
  name: 'Carol',
  avatarUrl: null
}

const given = (
  key: string,
  senders: ReactionSender[],
  ownReactionId: string | null = null
): Reaction => ({ key, count: senders.length, ownReactionId, senders })

const ids = (
  reaction: Reaction | undefined
): (string | undefined)[] | undefined =>
  reaction?.senders.map(sender => sender.userId)

describe('toggledReactions', () => {
  it('adds a new emoji last, given by the user alone and theirs', () => {
    const [heart, party] = toggledReactions([given('❤', [BOB])], '🎉', ME)

    expect(heart).toEqual(given('❤', [BOB]))
    expect(party?.key).toBe('🎉')
    expect(party?.count).toBe(1)
    expect(party?.ownReactionId).not.toBeNull()
    expect(ids(party)).toEqual([ME.userId])
  })

  it('adds the user to an emoji Bob gave: one more, theirs, after Bob', () => {
    const [thumb] = toggledReactions([given('👍', [BOB])], '👍', ME)

    expect(thumb?.count).toBe(2)
    expect(thumb?.ownReactionId).not.toBeNull()
    expect(ids(thumb)).toEqual([BOB.userId, ME.userId])
  })

  it('takes the user’s own back: one less, no longer theirs, the user gone', () => {
    const [thumb] = toggledReactions(
      [given('👍', [BOB, ME, CAROL], '$mine')],
      '👍',
      ME
    )

    expect(thumb?.count).toBe(2)
    expect(thumb?.ownReactionId).toBeNull()
    expect(ids(thumb)).toEqual([BOB.userId, CAROL.userId])
  })

  it('removes the emoji when the user was the last to give it', () => {
    const reactions = toggledReactions(
      [given('❤', [BOB]), given('👍', [ME], '$mine')],
      '👍',
      ME
    )

    expect(reactions).toEqual([given('❤', [BOB])])
  })

  it('takes back the user’s own spelled with U+FE0F when they click the bare one', () => {
    const reactions = toggledReactions([given('👍️', [ME], '$mine')], '👍', ME)

    expect(reactions).toEqual([])
  })

  it('takes back the user’s own entry, not Bob’s, when both spellings are listed', () => {
    const reactions = toggledReactions(
      [given('👍', [BOB]), given('👍️', [ME], '$mine')],
      '👍',
      ME
    )

    expect(reactions).toEqual([given('👍', [BOB])])
  })

  it('adds the user to Bob’s emoji whichever spelling the user clicks', () => {
    const [thumb, ...others] = toggledReactions([given('👍', [BOB])], '👍️', ME)

    expect(others).toEqual([])
    expect(thumb?.count).toBe(2)
    expect(thumb?.ownReactionId).not.toBeNull()
  })
})

describe('withToggledReaction', () => {
  it('toggles on the message named, and leaves the others as they were', () => {
    const other = aMessage({ id: '$2', reactions: [given('👍', [BOB])] })
    const messages = [
      aMessage({ id: '$1', reactions: [given('👍', [BOB])] }),
      other
    ]

    const [toggled, untouched] = withToggledReaction(messages, '$1', '👍', ME)

    expect(toggled?.reactions[0]?.count).toBe(2)
    expect(untouched).toBe(other)
  })

  it('leaves every message untouched when the message is not found', () => {
    const messages = [aMessage({ id: '$1', reactions: [given('👍', [BOB])] })]

    expect(withToggledReaction(messages, '$gone', '👍', ME)).toEqual(messages)
  })
})
