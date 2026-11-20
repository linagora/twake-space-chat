import { EventEmitter } from 'node:events'

import { MatrixEvent, RoomEvent, type Room as ClientRoom } from 'matrix-js-sdk'

import { type IncomingNotice } from '@/domain/notifications'

import { subscribeToIncoming } from './subscribeToIncoming'

const SILENT_KEY = 'app.twake.chat.silent'

const room: ClientRoom = {
  roomId: '!a:twake.app',
  name: 'Release',
  client: { pushRules: undefined }
} as never

const arrive = (
  content: Record<string, unknown>
): { notices: IncomingNotice[] } => {
  const client = new EventEmitter()
  Object.assign(client, { getUserId: () => '@me:twake.app' })
  const notices: IncomingNotice[] = []
  subscribeToIncoming(
    client as never,
    () => new Set<string>(),
    notice => notices.push(notice),
    () => new Map()
  )
  const event = new MatrixEvent({
    type: 'm.room.message',
    sender: '@bob:twake.app',
    event_id: '$1',
    room_id: room.roomId,
    origin_server_ts: Date.now(),
    content: { msgtype: 'm.text', body: 'shipping Friday', ...content }
  })
  client.emit(RoomEvent.Timeline, event, room, false)
  return { notices }
}

// Issue #1185: the receiving Twake client plays no sound for a message sent
// without sound, but the notification and the unread count stay (D418)
describe('subscribeToIncoming, a message sent without sound', () => {
  it('still tells it, as a silent one, with its text', () => {
    const { notices } = arrive({ [SILENT_KEY]: true })

    expect(notices).toEqual([
      expect.objectContaining({
        messageId: '$1',
        text: 'shipping Friday',
        isSilent: true
      })
    ])
  })

  it('stays silent even when it mentions the user', () => {
    const { notices } = arrive({
      [SILENT_KEY]: true,
      'm.mentions': { user_ids: ['@me:twake.app'] }
    })

    expect(notices).toEqual([
      expect.objectContaining({ isMention: true, isSilent: true })
    ])
  })

  it('does not mark a normal message as silent', () => {
    const { notices } = arrive({})

    expect(notices).toHaveLength(1)
    expect(notices[0]).not.toHaveProperty('isSilent', true)
  })

  it('takes only a true value for the mark', () => {
    const { notices } = arrive({ [SILENT_KEY]: 'yes' })

    expect(notices[0]).not.toHaveProperty('isSilent', true)
  })
})
