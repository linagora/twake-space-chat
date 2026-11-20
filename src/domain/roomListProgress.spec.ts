// PR #1379: the conversation with a person is chosen among the rooms the
// client holds; before the list is settled, a newer conversation not loaded
// yet would be missed. Settled: the sync answered, no step in flight, and
// every room held up to the automatic maximum of 500.
import { isRoomListSettled } from './roomListProgress'

describe('isRoomListSettled', () => {
  it('is not settled before the sync has answered', () => {
    expect(
      isRoomListSettled({ shown: 0, total: 0, isLoadingMore: false })
    ).toBe(false)
  })

  it('is not settled while a step of the list is in flight', () => {
    expect(
      isRoomListSettled({ shown: 100, total: 478, isLoadingMore: true })
    ).toBe(false)
  })

  it('is not settled between two steps, the list still partial', () => {
    expect(
      isRoomListSettled({ shown: 100, total: 478, isLoadingMore: false })
    ).toBe(false)
  })

  it('is settled once it holds every room', () => {
    expect(
      isRoomListSettled({ shown: 478, total: 478, isLoadingMore: false })
    ).toBe(true)
  })

  it('is settled with exactly 500 rooms, all held', () => {
    expect(
      isRoomListSettled({ shown: 500, total: 500, isLoadingMore: false })
    ).toBe(true)
  })

  it('is settled past 500 rooms once it holds 500: the list widens no more by itself', () => {
    expect(
      isRoomListSettled({ shown: 500, total: 800, isLoadingMore: false })
    ).toBe(true)
  })

  it('is not settled past 500 rooms while it holds fewer than 500', () => {
    expect(
      isRoomListSettled({ shown: 499, total: 800, isLoadingMore: false })
    ).toBe(false)
  })

  it('is not settled at 500 rooms held while a step is still in flight', () => {
    expect(
      isRoomListSettled({ shown: 500, total: 800, isLoadingMore: true })
    ).toBe(false)
  })
})
