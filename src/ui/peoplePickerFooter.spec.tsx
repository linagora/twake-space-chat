/** @jest-environment jsdom */
// The people picked show in the footer of the picker, over its action button,
// and the count is in that button (asked by Clément, 2026-12-02): picking the
// first person used to push the rows down under the pointer. Same for every
// screen that picks several people; the pick of one person does not change.
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { useState, type ReactElement } from 'react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { I18nProvider } from '@/app/i18n'
import { NO_PERMISSIONS, type RoomMemberDetail } from '@/domain/roomManagement'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryDirectory } from '@/test/fakes/InMemoryDirectory'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { aPerson } from '@/test/renderCreateRoom'
import { renderInChatApp, stubMediaBrowser } from '@/test/renderInChatApp'
import { withToasts } from '@/test/withToasts'

import { AddMembersDialog } from './AddMembersDialog'
import { CreateGroupPeople, type PickedPeople } from './CreateGroupPeople'
import { RoomOwnershipDialog } from './RoomOwnershipDialog'
import { RoomPermissions } from './RoomPermissions'
import { DirectPerson, type PickedPerson } from './create/DirectPerson'

const ROOM = '!room:localhost'
// The user of `renderInChatApp`
const ME = '@a:localhost'
const ANN = '@ann:localhost'
const BOB = '@bob:localhost'
const CAROL = '@carol:localhost'
const PEOPLE = [
  aPerson(ANN, 'Ann'),
  aPerson(BOB, 'Bob'),
  aPerson(CAROL, 'Carol')
]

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

function NewGroup(): ReactElement {
  const [picked, setPicked] = useState<PickedPeople>(new Map())
  return (
    <CreateGroupPeople
      back={null}
      picked={picked}
      onChange={setPicked}
      onNext={() => undefined}
      onCancel={() => undefined}
    />
  )
}

function DirectChat(): ReactElement {
  const [person, setPerson] = useState<PickedPerson | null>(null)
  return <DirectPerson person={person} onPick={setPerson} />
}

const addMembers = (isBroadcast: boolean): ReactElement => (
  <AddMembersDialog
    roomId={ROOM}
    memberIds={new Set()}
    isBroadcast={isBroadcast}
    canSetLevels
    ownPowerLevel={100}
    onClose={() => undefined}
    onInvited={() => undefined}
  />
)

function show(
  ui: ReactElement,
  lang: 'en' | 'fr' = 'en',
  roomHasThem = false
): { analytics: InMemoryAnalytics; management: InMemoryRoomManagement } {
  stubMediaBrowser()
  const analytics = new InMemoryAnalytics()
  const management = new InMemoryRoomManagement(ME)
  // Only Assign roles and the ownership pick among the members: the people
  // offered to add are not in the room yet.
  if (roomHasThem)
    management.members.set(
      ROOM,
      PEOPLE.map(person => aMember(person.userId, person.displayName))
    )
  management.permissions.set(ROOM, {
    ...NO_PERMISSIONS,
    canSetLevels: true,
    ownPowerLevel: 100
  })
  renderInChatApp(
    <I18nProvider lang={lang}>{withToasts(ui)}</I18nProvider>,
    new InMemoryChatRepository({}),
    management,
    {},
    { directory: new InMemoryDirectory({ contacts: PEOPLE }), analytics }
  )
  return { analytics, management }
}

interface PickerCase {
  screenName: string
  prefix: string
  submitId: string
  label: string
  ui: () => ReactElement
  open?: () => Promise<void>
}

const SEVERAL: PickerCase[] = [
  {
    screenName: 'Add members',
    prefix: 'add-member',
    submitId: 'add-members-submit',
    label: 'Add',
    ui: () => addMembers(false)
  },
  {
    screenName: 'Invite readers',
    prefix: 'add-member',
    submitId: 'add-members-submit',
    label: 'Invite',
    ui: () => addMembers(true)
  },
  {
    screenName: 'New group',
    prefix: 'create-people',
    submitId: 'create-group-next',
    label: 'Next',
    ui: () => <NewGroup />
  },
  {
    screenName: 'Assign roles',
    prefix: 'assign',
    submitId: 'assign-next',
    label: 'Next',
    ui: () => <RoomPermissions roomId={ROOM} onBack={() => undefined} />,
    open: async () => {
      fireEvent.click(await screen.findByTestId('permissions-add'))
    }
  }
]

async function showPicker(
  picker: PickerCase
): Promise<ReturnType<typeof show>> {
  const shown = show(picker.ui(), 'en', picker.prefix === 'assign')
  await picker.open?.()
  await waitFor(() => {
    expect(screen.getAllByTestId(`${picker.prefix}-option`)).toHaveLength(3)
  })
  return shown
}

function rowOf(prefix: string, name: string): HTMLElement {
  const row = screen
    .getAllByTestId(`${prefix}-option`)
    .find(each => within(each).queryByText(name))
  if (!row) throw new Error(`no row for ${name}`)
  return row
}

const pick = (prefix: string, ...names: string[]): void => {
  for (const name of names) fireEvent.click(rowOf(prefix, name))
}

/** The box of the list that scrolls: the rows are in it. */
function scrollerOf(row: HTMLElement): HTMLElement {
  for (let at = row.parentElement; at; at = at.parentElement) {
    const { overflow, overflowY } = getComputedStyle(at)
    if (/auto|scroll/.test(`${overflow} ${overflowY}`)) return at
  }
  throw new Error('the rows are in no scrolling box')
}

/** What is drawn over the first row in the list, as it would push it down. */
function drawnOverRows(prefix: string): string[] {
  const [first] = screen.getAllByTestId(`${prefix}-option`)
  if (!first) throw new Error('no row')
  return [...scrollerOf(first).querySelectorAll('*')]
    .filter(
      each =>
        !each.contains(first) &&
        (each.compareDocumentPosition(first) &
          Node.DOCUMENT_POSITION_FOLLOWING) !==
          0
    )
    .map(each => each.getAttribute('data-testid') ?? each.tagName)
}

const follows = (after: Element, before: Element): boolean =>
  (before.compareDocumentPosition(after) & Node.DOCUMENT_POSITION_FOLLOWING) !==
  0

describe.each(SEVERAL)('the people picked in « $screenName »', picker => {
  const { prefix, submitId, label } = picker

  it('show in the footer, outside the list, over the action button', async () => {
    await showPicker(picker)
    pick(prefix, 'Ann')

    const footer = screen.getByTestId(`${prefix}-footer`)
    const row = rowOf(prefix, 'Ann')
    expect(within(footer).getByTestId(`${prefix}-picked`)).toBeTruthy()
    expect(
      within(footer).getByTestId(`${prefix}-picked-person`).textContent
    ).toContain('Ann')
    expect(scrollerOf(row).contains(footer)).toBe(false)
    expect(follows(footer, row)).toBe(true)
    expect(
      follows(
        screen.getByTestId(submitId),
        screen.getByTestId(`${prefix}-picked`)
      )
    ).toBe(true)
  })

  it('put nothing over the rows: the first pick does not move them', async () => {
    await showPicker(picker)
    const before = drawnOverRows(prefix)
    pick(prefix, 'Ann')

    expect(drawnOverRows(prefix)).toEqual(before)
  })

  it('are in the order of the picks, the newest at the end', async () => {
    await showPicker(picker)
    pick(prefix, 'Carol', 'Ann')

    const people = screen.getAllByTestId(`${prefix}-picked-person`)
    expect(people).toHaveLength(2)
    expect(people[0]?.textContent).toContain('Carol')
    expect(people[1]?.textContent).toContain('Ann')
  })

  it('are counted in the action button, with no number at zero', async () => {
    await showPicker(picker)
    const submit = screen.getByTestId(submitId)
    expect(submit.textContent).toBe(label)

    pick(prefix, 'Ann')
    expect(screen.getByTestId(submitId).textContent).toBe(`${label} (1)`)
    pick(prefix, 'Bob', 'Carol')
    expect(screen.getByRole('button', { name: `${label} (3)` })).toBe(
      screen.getByTestId(submitId)
    )
    pick(prefix, 'Ann', 'Bob', 'Carol')
    expect(screen.getByTestId(submitId).textContent).toBe(label)
  })

  it('are no longer counted by « Selected users »', async () => {
    await showPicker(picker)
    pick(prefix, 'Ann')

    expect(screen.queryByTestId(`${prefix}-count`)).toBeNull()
    expect(screen.queryByText(/Selected users/)).toBeNull()
  })

  it('leave one by one by their cross: the search has the focus back', async () => {
    const { analytics } = await showPicker(picker)
    pick(prefix, 'Ann', 'Bob')
    fireEvent.click(
      within(screen.getByTestId(`${prefix}-footer`)).getByRole('button', {
        name: 'Remove Ann'
      })
    )

    expect(rowOf(prefix, 'Ann').getAttribute('aria-checked')).toBe('false')
    expect(rowOf(prefix, 'Bob').getAttribute('aria-checked')).toBe('true')
    expect(screen.getByTestId(submitId).textContent).toBe(`${label} (1)`)
    expect(document.activeElement).toBe(screen.getByTestId(`${prefix}-search`))
    expect(
      analytics.events.filter(event => event.name === 'picked_person_removed')
    ).toHaveLength(1)
  })

  it('all leave by « Clear all » of the footer, there only once somebody is picked', async () => {
    await showPicker(picker)
    expect(screen.queryByRole('button', { name: 'Clear all' })).toBeNull()
    expect(screen.queryByTestId(`${prefix}-deselect-all`)).toBeNull()

    pick(prefix, 'Ann', 'Bob')
    const clear = within(screen.getByTestId(`${prefix}-footer`)).getByRole(
      'button',
      { name: 'Clear all' }
    )
    expect(clear).toBe(screen.getByTestId(`${prefix}-deselect-all`))
    fireEvent.click(clear)

    for (const name of ['Ann', 'Bob'])
      expect(rowOf(prefix, name).getAttribute('aria-checked')).toBe('false')
    expect(screen.getByTestId(submitId).textContent).toBe(label)
    expect(screen.queryByTestId(`${prefix}-deselect-all`)).toBeNull()
  })
})

describe('« Select all »', () => {
  it.each(SEVERAL.filter(each => each.prefix !== 'assign'))(
    'is gone from « $screenName »',
    async picker => {
      await showPicker(picker)
      expect(screen.queryByTestId(`${picker.prefix}-select-all`)).toBeNull()
      expect(screen.queryByRole('button', { name: 'Select all' })).toBeNull()
    }
  )

  it('stays in « Assign roles »', async () => {
    const assign = SEVERAL.find(each => each.prefix === 'assign')
    if (!assign) throw new Error('no case')
    await showPicker(assign)
    fireEvent.click(screen.getByTestId('assign-select-all'))

    expect(screen.getByTestId('assign-next').textContent).toBe('Next (3)')
    expect(
      within(screen.getByTestId('assign-footer')).getAllByTestId(
        'assign-picked-person'
      )
    ).toHaveLength(3)
  })
})

describe('the footer of « Add members »', () => {
  it('speaks French', async () => {
    show(addMembers(false), 'fr')
    await screen.findAllByTestId('add-member-option')
    pick('add-member', 'Ann')

    const footer = screen.getByTestId('add-member-footer')
    expect(
      within(footer).getByRole('button', { name: 'Tout effacer' })
    ).toBeTruthy()
    expect(screen.getByTestId('add-members-submit').textContent).toBe(
      'Ajouter (1)'
    )
  })

  it('keeps those the server refused, and counts them alone', async () => {
    const { management } = show(addMembers(false))
    management.unknownUsers.add(BOB)
    await screen.findAllByTestId('add-member-option')
    pick('add-member', 'Ann', 'Bob')
    fireEvent.click(screen.getByTestId('add-members-submit'))

    await waitFor(() => {
      expect(screen.getByTestId('add-members-submit').textContent).toBe(
        'Add (1)'
      )
    })
    expect(
      within(screen.getByTestId('add-member-footer')).getByRole('button', {
        name: 'Remove Bob'
      })
    ).toBeTruthy()
  })

  it('leaves the roles of « Invite readers » in the body', async () => {
    show(addMembers(true))
    await screen.findAllByTestId('add-member-option')
    pick('add-member', 'Ann')

    const role = screen.getByRole('combobox', { name: /^role/i })
    expect(screen.getByTestId('add-member-footer').contains(role)).toBe(false)
    expect(scrollerOf(rowOf('add-member', 'Ann')).contains(role)).toBe(true)
  })
})

describe('the footer of « Add members », several people in a row', () => {
  it('lets several be removed, the search keeping the focus', async () => {
    show(addMembers(false))
    await screen.findAllByTestId('add-member-option')
    pick('add-member', 'Ann', 'Bob', 'Carol')
    const search = screen.getByTestId('add-member-search')

    for (const name of ['Ann', 'Bob']) {
      const cross = screen.getByRole('button', { name: `Remove ${name}` })
      cross.focus()
      fireEvent.click(cross)
      expect(document.activeElement).toBe(search)
    }
    expect(screen.getByTestId('add-members-submit').textContent).toBe('Add (1)')
  })

  it('gives the focus back to the search on « Clear all »', async () => {
    show(addMembers(false))
    await screen.findAllByTestId('add-member-option')
    pick('add-member', 'Ann', 'Bob')
    const clear = screen.getByTestId('add-member-deselect-all')
    clear.focus()
    fireEvent.click(clear)

    expect(document.activeElement).toBe(screen.getByTestId('add-member-search'))
  })
})

describe('the pick of one person stays as it is', () => {
  it('a direct chat: no footer, no strip, the whole id, the last pick replaces', async () => {
    show(<DirectChat />)
    await screen.findAllByTestId('create-person-option')
    expect(within(rowOf('create-person', 'Ann')).getByText(ANN)).toBeTruthy()
    pick('create-person', 'Ann', 'Bob')

    expect(rowOf('create-person', 'Ann').getAttribute('aria-checked')).toBe(
      'false'
    )
    expect(rowOf('create-person', 'Bob').getAttribute('aria-checked')).toBe(
      'true'
    )
    for (const part of ['footer', 'picked', 'deselect-all', 'select-all'])
      expect(screen.queryByTestId(`create-person-${part}`)).toBeNull()
  })

  it('the ownership: no footer, no strip, the whole id, no number in the button', async () => {
    show(
      <RoomOwnershipDialog
        roomId={ROOM}
        action="transfer"
        permissions={{
          ...NO_PERMISSIONS,
          canSetLevels: true,
          ownPowerLevel: 100
        }}
        onClose={() => undefined}
      />,
      'en',
      true
    )
    await screen.findAllByTestId('ownership-option')
    const next = screen.getByTestId('ownership-next').textContent
    expect(within(rowOf('ownership', 'Ann')).getByText(ANN)).toBeTruthy()
    act(() => {
      rowOf('ownership', 'Ann').click()
    })

    expect(screen.getByTestId('ownership-next').textContent).toBe(next)
    for (const part of ['footer', 'picked', 'deselect-all', 'select-all'])
      expect(screen.queryByTestId(`ownership-${part}`)).toBeNull()
  })
})
