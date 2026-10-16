import { type Scribe } from '@/application/ports/Scribe'
import { type Room } from '@/domain/room'
import { aRoom } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'

import { makeGuardedScribe } from './scribe'

const setup = (
  rooms: Partial<Room>[]
): { guarded: Scribe; asked: string[] } => {
  const asked: string[] = []
  const scribe: Scribe = {
    host: () => 'stack.example',
    isSignedIn: () => true,
    signIn: () => Promise.resolve(),
    rewrite: (roomId, _prompt, text) => {
      asked.push(text)
      return Promise.resolve(`${text}!`)
    }
  }
  const roomList = new InMemoryChatRepository({
    rooms: rooms.map(room => aRoom(room))
  })
  return { guarded: makeGuardedScribe(scribe, roomList), asked }
}

describe('guarded Scribe (D210)', () => {
  it('rewrites the draft of a clear room', async () => {
    const { guarded } = setup([{ id: '!clear' }])

    await expect(guarded.rewrite('!clear', 'make-shorter', 'hi')).resolves.toBe(
      'hi!'
    )
  })

  it('rewrites the draft of an encrypted channel its owner allowed', async () => {
    const { guarded } = setup([
      { id: '!on', isEncrypted: true, scribeOn: true }
    ])

    await expect(guarded.rewrite('!on', 'make-shorter', 'hi')).resolves.toBe(
      'hi!'
    )
  })

  it.each([
    ['an encrypted channel', { id: '!e', isEncrypted: true }],
    [
      'an encrypted direct room, even with the state',
      { id: '!e', isEncrypted: true, scribeOn: true, kind: 'direct' as const }
    ]
  ])('refuses %s and sends nothing', async (_name, room) => {
    const { guarded, asked } = setup([room])

    await expect(
      guarded.rewrite('!e', 'make-shorter', 'secret')
    ).rejects.toThrow('scribe_not_offered')
    expect(asked).toEqual([])
  })

  it('refuses a room it does not know', async () => {
    const { guarded, asked } = setup([])

    await expect(
      guarded.rewrite('!?', 'make-shorter', 'secret')
    ).rejects.toThrow('scribe_not_offered')
    expect(asked).toEqual([])
  })
})
