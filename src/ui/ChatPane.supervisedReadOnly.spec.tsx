/** @jest-environment jsdom */
import { fireEvent, screen, within } from '@testing-library/react'

import { type Reaction } from '@/domain/message'
import { aMessage } from '@/test/builders'
import { routerState } from '@/test/chatPaneMocks'
import type * as Mocks from '@/test/chatPaneMocks'
import {
  DESKTOP,
  ME,
  PEER,
  ROOM,
  anInfo,
  atWidth,
  channel,
  opened,
  renderPane,
  setUpChatPaneSpec
} from '@/test/chatPaneSpec'
import { hoverOn } from '@/test/engageMessage'

import { ThreadConversation } from './ThreadConversation'

/*
 * D945: « read only until Take over in that room ». The composer is not the
 * only way to write: reactions (quick ones, the menu, a pill), edit, delete,
 * pin and the composer of a thread window write as the bot too. None shows
 * on a supervised account until its owner takes the room over.
 *
 * Level chosen: the screens. Take-over is a state of the pane of a room
 * (ChatPaneFooter), not a fact the ports know, so a rule in quietServices
 * could not tell « taken over in this room » from « not yet ». Each write
 * entry point is therefore specified by what the owner sees.
 */

jest.mock(
  'react-router',
  () => jest.requireActual<typeof Mocks>('@/test/chatPaneMocks').routerMock
)
jest.mock('./useI18n', () => ({
  useI18n: () => ({
    t: (key: string, params?: Record<string, string>) => {
      let node: unknown = jest.requireActual<object>('@/locales/en.json')
      for (const part of key.split('.')) {
        node = (node as Record<string, unknown> | undefined)?.[part]
      }
      const text = typeof node === 'string' ? node : key
      return text.replace(
        /%\{(\w+)\}/g,
        (_m, name: string) => params?.[name] ?? ''
      )
    },
    lang: 'en'
  })
}))

setUpChatPaneSpec()

const THUMB: Reaction = {
  key: '👍',
  count: 1,
  ownReactionId: null,
  senders: [{ userId: PEER, name: 'Peer', avatarUrl: null }]
}
const MINE = aMessage({
  id: '$mine',
  senderId: ME,
  senderName: 'Me',
  isOwn: true,
  text: 'my own words',
  sentAt: 1000,
  reactions: [THUMB]
})

const SUPERVISED = {
  room: channel(),
  info: anInfo(),
  memberIds: [ME, PEER],
  isSupervised: true,
  ownName: 'Hermes',
  messages: [MINE]
}

async function hoverMessage(): Promise<void> {
  atWidth(DESKTOP)
  routerState.pathname = `/rooms/${ROOM}`
  await opened()
  await screen.findByText('my own words')
  hoverOn(await screen.findByTestId('message'))
}

const quickReactions = (): HTMLElement | null =>
  screen.queryByRole('toolbar', { name: 'Quick reactions' })

async function openMenu(): Promise<HTMLElement> {
  fireEvent.click(await screen.findByTestId('message-more'))
  return screen.findByRole('menu')
}

describe('the messages of a supervised bot account before « Take over »', () => {
  it('offers no quick reaction on hover', async () => {
    renderPane(SUPERVISED)

    await hoverMessage()

    expect(quickReactions()).toBeNull()
    expect(screen.queryByTestId('message-hover-reactions')).toBeNull()
  })

  it('offers no reaction, edit, delete or pin in the « … » menu', async () => {
    renderPane(SUPERVISED)
    await hoverMessage()

    const menu = await openMenu()

    expect(within(menu).queryByTestId('message-menu-quick')).toBeNull()
    for (const name of ['Edit', 'Delete', 'Pin']) {
      expect(within(menu).queryByRole('menuitem', { name })).toBeNull()
    }
  })

  it('sends no reaction when a reaction already there is clicked', async () => {
    const { repository } = renderPane(SUPERVISED)
    const save = jest.spyOn(repository, 'saveReaction')
    await hoverMessage()

    const pill = screen.queryByTestId('reaction')
    if (pill) fireEvent.click(pill)
    await new Promise(resolve => setTimeout(resolve, 20))

    expect(save).not.toHaveBeenCalled()
  })
})

describe('forwarding from a supervised bot account before « Take over »', () => {
  it('offers no « Forward » in the « … » menu', async () => {
    renderPane(SUPERVISED)
    await hoverMessage()

    const menu = await openMenu()

    expect(within(menu).queryByRole('menuitem', { name: 'Forward' })).toBeNull()
  })

  it('offers no « Forward » in the selection bar', async () => {
    renderPane(SUPERVISED)
    await hoverMessage()
    const menu = await openMenu()
    const select = within(menu).queryByTestId('message-select')
    if (select) fireEvent.click(select)
    await new Promise(resolve => setTimeout(resolve, 20))

    const bar = screen.queryByTestId('message-selection-bar')
    expect(
      bar ? within(bar).queryByRole('button', { name: 'Forward' }) : null
    ).toBeNull()
  })

  it('offers « Forward » again in the menu and the selection bar once the room is taken over', async () => {
    renderPane(SUPERVISED)
    await hoverMessage()
    fireEvent.click(await screen.findByRole('button', { name: 'Take over' }))
    await screen.findByRole('textbox')
    hoverOn(await screen.findByTestId('message'))
    const menu = await openMenu()
    expect(within(menu).getByRole('menuitem', { name: 'Forward' })).toBeTruthy()

    fireEvent.click(within(menu).getByTestId('message-select'))

    const bar = await screen.findByTestId('message-selection-bar')
    expect(within(bar).getByRole('button', { name: 'Forward' })).toBeTruthy()
  })
})

describe('the same messages once the owner takes the room over', () => {
  it('offers the quick reactions, Edit, Delete and Pin again', async () => {
    renderPane(SUPERVISED)
    await hoverMessage()
    fireEvent.click(await screen.findByRole('button', { name: 'Take over' }))
    await screen.findByRole('textbox')
    hoverOn(await screen.findByTestId('message'))

    expect(
      await screen.findByRole('toolbar', { name: 'Quick reactions' })
    ).toBeTruthy()
    const menu = await openMenu()
    for (const name of ['Edit', 'Delete', 'Pin']) {
      expect(within(menu).getByRole('menuitem', { name })).toBeTruthy()
    }
  })
})

describe('the thread window of a supervised bot account', () => {
  const thread = (
    <ThreadConversation
      roomId={ROOM}
      threadId="$root"
      problem={null}
      onProblem={() => undefined}
      onOpenProfile={() => undefined}
    />
  )

  it('has no reply field before « Take over »', async () => {
    renderPane({ ...SUPERVISED, beside: thread })

    await opened()
    await screen.findByRole('button', { name: 'Take over' })

    expect(screen.queryAllByRole('textbox')).toHaveLength(0)
  })

  it('has its reply field once the room is taken over', async () => {
    renderPane({ ...SUPERVISED, beside: thread })
    await opened()

    fireEvent.click(await screen.findByRole('button', { name: 'Take over' }))

    // The composer of the room and the one of the thread
    expect(await screen.findAllByRole('textbox')).toHaveLength(2)
  })

  it('has its reply field for a person', async () => {
    renderPane({ ...SUPERVISED, isSupervised: false, beside: thread })
    await opened()

    expect((await screen.findAllByRole('textbox')).length).toBe(2)
  })
})
