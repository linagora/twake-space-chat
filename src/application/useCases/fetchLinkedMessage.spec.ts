// Clément, 2026-11-26 (« option A »): the message a link points at, for its
// quote card: who wrote it, in which room, when, its text and its file. Null
// when the reader cannot read it (not in the room, gone, not decryptable):
// the screen then shows no card.
import { type Attachment } from '@/domain/attachment'
import { type LinkedMessage, type Message } from '@/domain/message'
import { aMessage, aRoom } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { chatPorts } from '@/test/fakes/chatPorts'

import { makeFetchLinkedMessage } from './fetchLinkedMessage'

const DESIGN = '!design:t'
const AVATAR = 'mxc://t/bob'
const PICTURE: Attachment = {
  kind: 'image',
  name: 'mockup.png',
  mimeType: 'image/png',
  size: 4,
  isEncrypted: false,
  dimensions: null,
  duration: null
}

const bobSaid = (overrides: Partial<Message> = {}): Message =>
  aMessage({
    id: '$linked',
    senderId: '@bob:t',
    senderName: 'Bob',
    senderAvatarUrl: AVATAR,
    text: 'The mockups are ready.',
    sentAt: 1_741_953_600_000,
    ...overrides
  })

/** The use case over a « Design » room that holds these messages. */
const fetchIn = (
  messages: readonly Message[]
): ((roomId: string, eventId: string) => Promise<LinkedMessage | null>) =>
  makeFetchLinkedMessage(
    chatPorts(
      new InMemoryChatRepository({
        rooms: [aRoom({ id: DESIGN, name: 'Design' })],
        messages: { [DESIGN]: messages }
      })
    )
  )

describe('fetchLinkedMessage', () => {
  it('gives the linked message: its room, sender, date and text', async () => {
    const fetch = fetchIn([bobSaid({ id: '$before' }), bobSaid()])

    expect(await fetch(DESIGN, '$linked')).toEqual({
      roomId: DESIGN,
      eventId: '$linked',
      roomName: 'Design',
      senderId: '@bob:t',
      senderName: 'Bob',
      senderAvatarUrl: AVATAR,
      sentAt: 1_741_953_600_000,
      text: 'The mockups are ready.',
      isDeleted: false,
      attachment: null
    })
  })

  it('gives the file of the linked message, for its thumbnail', async () => {
    const fetch = fetchIn([
      bobSaid({ text: 'mockup.png', attachment: PICTURE })
    ])

    expect((await fetch(DESIGN, '$linked'))?.attachment).toEqual(PICTURE)
  })

  it('says a deleted message is deleted, with who, where and when, without text nor file', async () => {
    const fetch = fetchIn([bobSaid({ text: '', notice: 'deleted' })])

    expect(await fetch(DESIGN, '$linked')).toMatchObject({
      roomName: 'Design',
      senderId: '@bob:t',
      senderName: 'Bob',
      sentAt: 1_741_953_600_000,
      text: '',
      isDeleted: true,
      attachment: null
    })
  })

  it.each([
    ['the room does not hold', DESIGN, '$gone'],
    ['is in a room the reader is not in', '!elsewhere:t', '$linked']
  ])('gives nothing for a message that %s', async (_case, roomId, eventId) => {
    expect(await fetchIn([bobSaid()])(roomId, eventId)).toBeNull()
  })

  it('gives nothing for a message this device cannot decrypt', async () => {
    const fetch = fetchIn([
      bobSaid({ text: '', undecryptable: 'missing_keys' })
    ])

    expect(await fetch(DESIGN, '$linked')).toBeNull()
  })
})
