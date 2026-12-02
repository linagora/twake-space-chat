/** @jest-environment jsdom */
// What « Add members » says of the room and of each person (asked by Clément,
// 2026-12-02): the room under the title, the short id of the own server, the
// whole one and « External » for another, who is already in the room, and how
// to invite somebody the search does not find. Driven from the members of the
// room, where the user opens it.
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { type ReactElement } from 'react'

import { I18nProvider } from '@/app/i18n'
import { type Contact } from '@/domain/contact'
import { type RoomInfo } from '@/domain/message'
import { NO_PERMISSIONS, type RoomMemberDetail } from '@/domain/roomManagement'
import { DensityProvider } from '@/ds/Density/Density'
import { aRoom } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryDirectory } from '@/test/fakes/InMemoryDirectory'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { aPerson } from '@/test/renderCreateRoom'
import { renderInChatApp, stubMediaBrowser } from '@/test/renderInChatApp'

import { CreateGroupPeople } from './CreateGroupPeople'
import { RoomMembers } from './RoomMembers'
import { RoomPermissions } from './RoomPermissions'
import { SpaceLanding } from './SpaceLanding'

jest.mock('react-router', () => ({
  useSearchParams: () => [new URLSearchParams(), () => undefined],
  useLocation: () => ({ pathname: '/' }),
  useNavigate: () => () => undefined
}))

const ROOM = '!room:localhost'
// The user of `renderInChatApp`, on the server « localhost »
const ME = '@a:localhost'
const ANN: Contact = {
  ...aPerson('@ann:localhost', 'Ann'),
  emails: ['ann@corp.example']
}
const NORA: Contact = {
  ...aPerson('@nora:partner.example', 'Nora'),
  emails: ['nora@partner.example']
}
/** In the room, and a contact. */
const BOB = aPerson('@bob:localhost', 'Bob')
/** Invited to the room, and a contact. */
const IVAN = aPerson('@ivan:localhost', 'Ivan')
/** In the room, in no contact of the user. */
const ZOE = aPerson('@zoe:localhost', 'Zoe')

const aMember = (
  person: Contact,
  overrides: Partial<RoomMemberDetail> = {}
): RoomMemberDetail => ({
  userId: person.userId,
  name: person.displayName,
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

// Three joined, one invited: « 3 members », as in the header of the room
const IN_ROOM = [
  aMember(aPerson(ME, 'Me'), { powerLevel: 100, role: 'admin' }),
  aMember(BOB),
  aMember(ZOE),
  aMember(IVAN, { isInvited: true })
]

const INFO: RoomInfo = {
  roomId: ROOM,
  name: 'Product team',
  avatarUrl: null,
  memberCount: 3,
  description: null,
  shareAlias: null,
  notificationLevel: 'all'
}

function show(
  ui: ReactElement,
  {
    lang = 'en',
    isCompact = false,
    isSpace = false,
    members = IN_ROOM
  }: {
    lang?: 'en' | 'fr'
    isCompact?: boolean
    isSpace?: boolean
    members?: RoomMemberDetail[]
  } = {}
): InMemoryRoomManagement {
  stubMediaBrowser()
  const management = new InMemoryRoomManagement(ME)
  management.members.set(ROOM, members)
  management.permissions.set(ROOM, {
    ...NO_PERMISSIONS,
    canInvite: true,
    canSetLevels: true,
    ownPowerLevel: 100
  })
  renderInChatApp(
    <I18nProvider lang={lang}>
      <DensityProvider compact={isCompact}>{ui}</DensityProvider>
    </I18nProvider>,
    new InMemoryChatRepository({
      rooms: [aRoom({ id: ROOM, name: 'Product team', isSpace })],
      infos: [INFO]
    }),
    management,
    {},
    { directory: new InMemoryDirectory({ contacts: [ANN, NORA, BOB, IVAN] }) }
  )
  return management
}

async function showAddMembers(
  options: Parameters<typeof show>[1] = {}
): Promise<InMemoryRoomManagement> {
  const management = show(<RoomMembers roomId={ROOM} />, options)
  // The members are read: the dialog knows who is in the room
  await waitFor(() => {
    expect(screen.getAllByTestId('member')).toHaveLength(IN_ROOM.length)
  })
  fireEvent.click(screen.getByTestId('invite-member'))
  await screen.findAllByTestId('add-member-option')
  return management
}

const search = (text: string): void => {
  fireEvent.change(screen.getByTestId('add-member-search'), {
    target: { value: text }
  })
}

async function findRow(prefix: string, name: string): Promise<HTMLElement> {
  return waitFor(() => {
    const row = screen
      .getAllByTestId(`${prefix}-option`)
      .find(each => each.textContent.includes(name))
    if (!row) throw new Error(`no row for ${name}`)
    return row
  })
}

const isDisabled = (row: HTMLElement): boolean =>
  row.hasAttribute('disabled') || row.getAttribute('aria-disabled') === 'true'

describe('the room under the title of « Add members »', () => {
  it('is its name and how many members it has', async () => {
    await showAddMembers()

    const room = await screen.findByTestId('add-members-room')
    await waitFor(() => {
      expect(room.textContent).toContain('Product team')
      expect(room.textContent).toContain('3 members')
    })
  })

  it('shows from the card of a space too', async () => {
    show(
      <SpaceLanding
        info={INFO}
        isOpenToAll={false}
        onOpenInfo={() => undefined}
      />,
      { isSpace: true }
    )
    fireEvent.click(await screen.findByTestId('space-invite'))

    const room = await screen.findByTestId('add-members-room')
    await waitFor(() => {
      expect(room.textContent).toContain('Product team')
      expect(room.textContent).toContain('3 members')
    })
  })
})

const PICKERS: [string, string, () => Promise<void>][] = [
  [
    'Add members',
    'add-member',
    async () => {
      await showAddMembers()
    }
  ],
  [
    'New group',
    'create-people',
    () => {
      show(
        <CreateGroupPeople
          back={null}
          picked={new Map()}
          onChange={() => undefined}
          onNext={() => undefined}
          onCancel={() => undefined}
        />
      )
      return Promise.resolve()
    }
  ],
  [
    'Assign roles',
    'assign',
    async () => {
      show(<RoomPermissions roomId={ROOM} onBack={() => undefined} />, {
        members: [...IN_ROOM, aMember(ANN), aMember(NORA)]
      })
      fireEvent.click(await screen.findByTestId('permissions-add'))
    }
  ]
]

describe.each(PICKERS)(
  'a person in the rows of « %s »',
  (_name, prefix, open) => {
    it('of the own server shows the short id, without « External »', async () => {
      await open()
      const row = await findRow(prefix, 'Ann')

      expect(within(row).getByText('@ann')).toBeTruthy()
      expect(within(row).queryByText('@ann:localhost')).toBeNull()
      expect(within(row).queryByText('External')).toBeNull()
    })

    it('of another server shows the whole id and « External »', async () => {
      await open()
      const row = await findRow(prefix, 'Nora')

      expect(within(row).getByText('@nora:partner.example')).toBeTruthy()
      expect(within(row).getByText('External')).toBeTruthy()
    })

    it('shows the whole id where the search has a « : », with its match', async () => {
      await open()
      await findRow(prefix, 'Ann')
      fireEvent.change(screen.getByTestId(`${prefix}-search`), {
        target: { value: 'ann:loc' }
      })

      await waitFor(() => {
        const row = screen.getByTestId(`${prefix}-option`)
        expect(row.textContent).toContain('@ann:localhost')
        expect(within(row).getByTestId('highlight').textContent).toBe('ann:loc')
      })
    })
  }
)

describe('the rows of « Add members »', () => {
  it('keep the line of the e-mail', async () => {
    await showAddMembers()

    const row = await findRow('add-member', 'Ann')
    expect(within(row).getByText('ann@corp.example')).toBeTruthy()
  })

  it('keep the whole id at hand, and invite it', async () => {
    const management = await showAddMembers()
    const row = await findRow('add-member', 'Ann')
    // On hover, for a screen reader…: wherever the row gives it
    expect(row.outerHTML).toContain('@ann:localhost')

    fireEvent.click(row)
    fireEvent.click(screen.getByTestId('add-members-submit'))
    await waitFor(() => {
      expect(management.invited.map(each => each.userId)).toEqual([
        '@ann:localhost'
      ])
    })
  })

  it('say « External » in Compact too, where the e-mail hides the id', async () => {
    await showAddMembers({ isCompact: true })

    const nora = await findRow('add-member', 'Nora')
    expect(within(nora).getByText('External')).toBeTruthy()
  })

  it('say « Externe » in French', async () => {
    await showAddMembers({ lang: 'fr' })

    const nora = await findRow('add-member', 'Nora')
    expect(within(nora).getByText('Externe')).toBeTruthy()
  })
})

describe('who is already in the room, in « Add members »', () => {
  it('is not listed without a search', async () => {
    await showAddMembers()
    await findRow('add-member', 'Ann')

    const rows = screen
      .getAllByTestId('add-member-option')
      .map(row => row.textContent)
      .join('\n')
    for (const name of ['Bob', 'Ivan', 'Zoe']) expect(rows).not.toContain(name)
  })

  it.each([
    ['Bob', 'a contact', 'Already a member'],
    ['Zoe', 'no contact', 'Already a member'],
    ['Ivan', 'invited', 'Invited']
  ])(
    'shows greyed with a search: %s (%s), « %s »',
    async (name, _who, label) => {
      const management = await showAddMembers()
      search(name.toLowerCase())
      const row = await findRow('add-member', name)

      expect(within(row).getByText(label)).toBeTruthy()
      expect(isDisabled(row)).toBe(true)

      // Not pickable
      fireEvent.click(row)
      expect(screen.queryAllByTestId('add-member-picked-person')).toEqual([])
      expect(
        screen.getByTestId<HTMLButtonElement>('add-members-submit').disabled
      ).toBe(true)
      expect(management.invited).toEqual([])
    }
  )

  it('is one greyed row for the whole id typed, never offered as a new person', async () => {
    await showAddMembers()
    search('@bob:localhost')
    await screen.findByText('Already a member')

    const rows = screen.getAllByTestId('add-member-option')
    expect(rows).toHaveLength(1)
    expect(rows.every(isDisabled)).toBe(true)
  })

  it('reads « Déjà membre » in French', async () => {
    await showAddMembers({ lang: 'fr' })
    search('bob')

    const row = await findRow('add-member', 'Bob')
    expect(within(row).getByText('Déjà membre')).toBeTruthy()
  })
})

describe('a search of « Add members » that finds nobody', () => {
  it('says to type the whole id', async () => {
    await showAddMembers()
    expect(screen.queryByText(/@name:server/)).toBeNull()
    search('qzxwv')

    expect(await screen.findByText(/@name:server/)).toBeTruthy()
  })

  it('says nothing of it when somebody is found', async () => {
    await showAddMembers()
    search('nora')
    await findRow('add-member', 'Nora')

    expect(screen.queryByText(/@name:server/)).toBeNull()
  })
})
