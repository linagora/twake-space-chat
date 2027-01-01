import {
  createClient,
  Direction,
  EventType,
  MatrixEvent,
  Room,
  type Thread
} from 'matrix-js-sdk'

import { MatrixAccountPrefs } from './MatrixAccountPrefs'
import { MatrixNotificationSettings } from './MatrixNotificationSettings'
import { MatrixTimelines } from './MatrixTimelines'

const ROOM_ID = '!room:twake.app'
const ME = '@alice:twake.app'

const textEvent = (id: string, at: number, content = {}): MatrixEvent =>
  new MatrixEvent({
    type: EventType.RoomMessage,
    event_id: id,
    room_id: ROOM_ID,
    sender: ME,
    origin_server_ts: at,
    content: { msgtype: 'm.text', body: id, ...content }
  })

async function timelinesWithThread(): Promise<{
  timelines: MatrixTimelines
  notify: jest.Mock
  answer: (hasMore: boolean) => void
}> {
  const client = createClient({
    baseUrl: 'https://matrix.twake.app',
    userId: ME
  })
  Object.assign(client, { clientOpts: { threadSupport: true } })
  const room = new Room(ROOM_ID, client, ME)
  const root = textEvent('$root', 1)
  await room.addLiveEvents([root], { addToState: false })
  client.store.storeRoom(room)
  const reply = textEvent('$reply', 2, {
    'm.relates_to': { rel_type: 'm.thread', event_id: '$root' }
  })
  const thread: Thread = room.createThread('$root', root, [], false)
  thread.addEvents([reply], false)
  thread.liveTimeline.setPaginationToken('older', Direction.Backward)
  let answer: (hasMore: boolean) => void = () => undefined
  jest.spyOn(client, 'paginateEventTimeline').mockReturnValue(
    new Promise(resolve => {
      answer = resolve
    })
  )
  const notify = jest.fn()
  const timelines = new MatrixTimelines(
    client,
    new MatrixAccountPrefs(client, () => undefined),
    new MatrixNotificationSettings(client),
    notify
  )
  return {
    timelines,
    notify,
    answer: hasMore => {
      answer(hasMore)
    }
  }
}

beforeEach(() => {
  jest.useFakeTimers()
})

afterEach(() => {
  jest.useRealTimers()
})

describe('a thread whose older replies the server never sends', () => {
  it('shows the replies it holds', async () => {
    const { timelines } = await timelinesWithThread()
    const shown = jest.fn()

    void timelines.fetchThreadMessages(ROOM_ID, '$root').then(messages => {
      shown(messages?.map(message => message.id))
      return undefined
    })
    await jest.advanceTimersByTimeAsync(20_000)

    expect(shown).toHaveBeenCalledWith(['$root', '$reply'])
  })

  it('tells the screens when the answer comes late', async () => {
    const { timelines, notify, answer } = await timelinesWithThread()
    void timelines.fetchThreadMessages(ROOM_ID, '$root')
    await jest.advanceTimersByTimeAsync(20_000)
    notify.mockClear()

    answer(false)
    await jest.advanceTimersByTimeAsync(0)

    expect(notify).toHaveBeenCalledWith(ROOM_ID)
  })
})
