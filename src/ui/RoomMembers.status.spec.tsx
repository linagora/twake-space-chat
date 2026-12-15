/** @jest-environment jsdom */
// Clément, 2026-12-15: the status of a person is more visible. The members of
// a room show it under their name, with its emoji; only for the rows near the
// viewport, as ContactRow reads the presence (D466 refused it for all).
import { act, screen } from '@testing-library/react'

import { type RoomMemberDetail } from '@/domain/roomManagement'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { renderWithStatuses } from '@/test/renderWithStatuses'

import { RoomMembers } from './RoomMembers'

jest.mock('react-router', () => ({
  useSearchParams: () => [new URLSearchParams(), jest.fn()]
}))
jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key, lang: 'en' })
}))

const ROOM = '!r'
const ALICE = '@alice:localhost'
const BOB = '@bob:localhost'

const aMember = (userId: string, name: string): RoomMemberDetail => ({
  userId,
  name,
  avatarUrl: null,
  powerLevel: 0,
  role: 'member',
  isInvited: false,
  isBot: false,
  isReadOnly: false,
  isCreator: false,
  isOwner: false
})

type Callback = (
  entries: { target: Element; isIntersecting: boolean }[]
) => void
const observers: { callback: Callback; seen: Set<Element> }[] = []

class FakeObserver {
  readonly seen = new Set<Element>()
  constructor(callback: Callback) {
    observers.push({ callback, seen: this.seen })
  }
  observe(element: Element): void {
    this.seen.add(element)
  }
  unobserve(element: Element): void {
    this.seen.delete(element)
  }
  disconnect(): void {
    this.seen.clear()
  }
  takeRecords(): [] {
    return []
  }
}

/** The viewport reaches the row of that member. */
function scrollTo(name: string): void {
  const row = screen
    .getAllByTestId('member')
    .find(each => each.textContent.includes(name))
  if (!row) throw new Error(name)
  act(() => {
    for (const { callback, seen } of observers) {
      const target = [...seen].find(each => each.contains(row))
      if (target) callback([{ target, isIntersecting: true }])
    }
  })
}

function renderMembers(): void {
  const rooms = new InMemoryRoomManagement('@me:localhost')
  rooms.members.set(ROOM, [aMember(ALICE, 'Alice'), aMember(BOB, 'Bob')])
  renderWithStatuses(
    <RoomMembers roomId={ROOM} isBroadcast={false} />,
    { [ALICE]: '🏖️ En vacances', [BOB]: 'Au bureau' },
    new InMemoryChatRepository({}),
    rooms
  )
}

describe('RoomMembers, the status of each member', () => {
  beforeEach(() => {
    observers.length = 0
    globalThis.IntersectionObserver = FakeObserver as never
  })

  it('shows the status of a member under their name, emoji kept', async () => {
    renderMembers()
    await screen.findByText('Alice')
    scrollTo('Alice')

    const status = await screen.findByText('🏖️ En vacances')

    expect(status.dataset.testid).toBe('member-status')
  })

  it('shows the status of the rows near the viewport only', async () => {
    renderMembers()
    await screen.findByText('Alice')
    scrollTo('Alice')
    await screen.findByText('🏖️ En vacances')

    expect(screen.queryByText('Au bureau')).toBeNull()

    scrollTo('Bob')

    expect(await screen.findByText('Au bureau')).toBeTruthy()
  })

  it('shows nothing before any row is near', async () => {
    renderMembers()
    await screen.findByText('Alice')

    expect(screen.queryByTestId('member-status')).toBeNull()
  })
})
