/** @jest-environment jsdom */
// Clément, 2026-11-25: in the Members tab of the room info, the role badge
// of a member (« Owner », « Moderator », « Read only », « Invited ») is
// aligned to the right edge of the row, at the same x whatever the length of
// the name and of the Matrix id: it never follows the identity.
//
// jsdom lays nothing out: these specs read the styles a browser places the
// badge with (something takes the free space before it). The equal right
// edges, with and without the hover actions, are measured by
// `e2e/tests/member-badge-align.e2e.ts`.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { screen } from '@testing-library/react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { NO_PERMISSIONS, type RoomMemberDetail } from '@/domain/roomManagement'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'
import { renderWithTheme } from '@/test/renderWithTheme'

import { RoomMembers } from './RoomMembers'
import { ChatAppProvider } from './chatAppContext'

jest.mock('react-router', () => ({
  useSearchParams: () => [new URLSearchParams(), jest.fn()]
}))
jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key, lang: 'en' })
}))

const ROOM = '!r'
const ME = '@me:localhost'

const aMember = (
  userId: string,
  overrides: Partial<RoomMemberDetail> = {}
): RoomMemberDetail => ({
  userId,
  name: userId,
  avatarUrl: null,
  powerLevel: 0,
  role: 'member',
  isInvited: false,
  isBot: false,
  isReadOnly: false,
  isCreator: false,
  isOwner: false,
  ...overrides
})

const MEMBERS = [
  aMember(ME, {
    name: 'Me',
    role: 'admin',
    isOwner: true,
    isCreator: true,
    powerLevel: 100
  }),
  aMember('@jo:localhost', { name: 'Jo', role: 'moderator', powerLevel: 50 }),
  aMember('@aleksandra_wisniewska_kowalczyk_of_linagora_product:localhost', {
    name: 'Aleksandra Wiśniewska-Kowalczyk (Linagora — Product)'
  }),
  aMember('@reader:localhost', { name: 'Reader', isReadOnly: true }),
  aMember('@guest:localhost', { name: 'Guest', isInvited: true })
]

const BADGES = [
  'permissions.owner',
  'permissions.moderator',
  'members.readOnly',
  'members.invited'
]

function setup(): void {
  const rooms = new InMemoryRoomManagement(ME)
  rooms.members.set(ROOM, MEMBERS)
  rooms.bannedMembers.set(ROOM, [])
  // The owner looks: the others get their hover actions (remove)
  rooms.permissions.set(ROOM, {
    ...NO_PERMISSIONS,
    ownPowerLevel: 100,
    canRemove: true
  })
  const app = createChatApp({
    ...chatPorts(new InMemoryChatRepository({})),
    roomManagement: rooms,
    encryption: new InMemoryEncryption({ validKey: 'k' }),
    verification: new InMemoryEncryption({ validKey: 'k' }),
    analytics: new InMemoryAnalytics()
  })
  renderWithTheme(
    <QueryClientProvider client={new QueryClient()}>
      <ChatAppProvider value={{ app, accountKey: ME, userId: ME }}>
        <RoomMembers roomId={ROOM} />
      </ChatAppProvider>
    </QueryClientProvider>
  )
}

/** The badge is pushed to the right: its own `margin-left: auto`, or the
 * element before it in the row grows over the free space and may shrink
 * below its text (min-width 0), so a long name never moves the badge. */
function pushedRight(badge: HTMLElement): {
  marginLeft: string
  before: { flexGrow: string; minWidth: string } | null
} {
  const before = badge.previousElementSibling
  const style = before ? getComputedStyle(before) : null
  return {
    marginLeft: getComputedStyle(badge).marginLeft,
    before: style
      ? { flexGrow: style.flexGrow, minWidth: style.minWidth }
      : null
  }
}

const isPushedRight = (at: ReturnType<typeof pushedRight>): boolean =>
  at.marginLeft === 'auto' ||
  (at.before !== null &&
    Number(at.before.flexGrow) >= 1 &&
    /^0(px)?$/.test(at.before.minWidth))

describe('RoomMembers, the role badge of a member', () => {
  it.each(BADGES)(
    'the badge « %s » is pushed to the right edge of its row',
    async key => {
      setup()

      const badge = await screen.findByText(key)
      const at = pushedRight(badge)
      expect({ key, at, isPushedRight: isPushedRight(at) }).toEqual({
        key,
        at,
        isPushedRight: true
      })
    }
  )

  it('places every badge the same way, whatever the name beside it', async () => {
    setup()

    await screen.findByText('permissions.owner')
    const ways = BADGES.map(key => {
      const badge = screen.getByText(key)
      return { ...pushedRight(badge), tag: badge.tagName }
    })
    expect(new Set(ways.map(way => JSON.stringify(way))).size).toBe(1)
  })

  // The owner sees no action on their own row, a remove (and a ban) on the
  // others: at rest those actions are hidden, and the badge stays at the same
  // x in every row. Either they take no room at rest (out of the flow), or
  // every row keeps the same room after its badge.
  it('keeps the badge at the same x in a row with hover actions and in one without', async () => {
    setup()

    await screen.findByText('permissions.owner')
    const roomAfter = BADGES.map(key => ({
      key,
      inFlowAfter: inFlowAfter(screen.getByText(key))
    }))
    const counts = new Set(roomAfter.map(row => row.inFlowAfter))
    expect({ roomAfter, sameEverywhere: counts.size === 1 }).toEqual({
      roomAfter,
      sameEverywhere: true
    })
  })
})

/** How many elements after the badge take room in the flow of the row: an
 * element hidden by opacity or visibility still takes it, one positioned
 * out of the flow or not displayed does not. */
function inFlowAfter(badge: HTMLElement): number {
  let count = 0
  for (
    let next = badge.nextElementSibling;
    next;
    next = next.nextElementSibling
  ) {
    const style = getComputedStyle(next)
    if (style.display === 'none') continue
    if (style.position === 'absolute' || style.position === 'fixed') continue
    count++
  }
  return count
}
