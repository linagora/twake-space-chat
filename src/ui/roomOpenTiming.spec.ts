import {
  ROOM_OPEN_MEASURE,
  listenRoomOpen,
  markRoomOpenShown,
  markRoomOpenStart
} from './roomOpenTiming'

describe('the room open measure', () => {
  afterEach(() => {
    listenRoomOpen(null)
    jest.restoreAllMocks()
  })

  it('measures from the first render of a room to its first message', () => {
    const heard: number[] = []
    listenRoomOpen(ms => heard.push(ms))
    markRoomOpenStart('!a')
    markRoomOpenStart('!a')
    markRoomOpenShown('!a')
    markRoomOpenShown('!a')

    expect(performance.getEntriesByName(ROOM_OPEN_MEASURE)).toHaveLength(1)
    expect(heard).toHaveLength(1)
  })

  it('ignores a room that was not the one opened', () => {
    const heard: number[] = []
    listenRoomOpen(ms => heard.push(ms))
    markRoomOpenStart('!b')
    markRoomOpenShown('!other')

    expect(heard).toEqual([])
  })

  it('measures a room opened again after another', () => {
    const heard: number[] = []
    listenRoomOpen(ms => heard.push(ms))
    markRoomOpenStart('!c')
    markRoomOpenShown('!c')
    markRoomOpenStart('!d')
    markRoomOpenShown('!d')
    markRoomOpenStart('!c')
    markRoomOpenShown('!c')

    expect(heard).toHaveLength(3)
  })
})
