/** @jest-environment jsdom */
import { fireEvent, screen } from '@testing-library/react'

import { routerState } from '@/test/chatPaneMocks'
import type * as Mocks from '@/test/chatPaneMocks'
import {
  ME,
  PEER,
  ROOM,
  anInfo,
  channel,
  opened,
  renderPane,
  setUpChatPaneSpec
} from '@/test/chatPaneSpec'

/*
 * D943. In a room of a supervised bot account the composer is replaced by a
 * bar « Reading as <bot name> (read only) » with « Take over »; once taken
 * over the composer shows. For a person, a room with a bot account of an
 * owner says in its header that the owner can read the conversation.
 */

jest.mock(
  'react-router',
  () => jest.requireActual<typeof Mocks>('@/test/chatPaneMocks').routerMock
)
// The real English of the app: the spec names no key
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

const HERMES = '@bot.alice.hermes:test'
const SUPERVISED = {
  room: channel(),
  info: anInfo(),
  memberIds: [ME, PEER],
  isSupervised: true,
  ownName: 'Hermes'
}
const OWNER_LINE = 'Its owner can read this conversation'

const field = (): HTMLElement | null => screen.queryByRole('textbox')
const takeOver = (): HTMLElement =>
  screen.getByRole('button', { name: 'Take over' })

describe('the room of a supervised bot account', () => {
  beforeEach(() => {
    routerState.pathname = `/rooms/${ROOM}`
  })

  it('shows « Reading as <name> (read only) » instead of the composer', async () => {
    renderPane(SUPERVISED)

    await opened()
    expect(
      await screen.findByText('Reading as Hermes (read only)')
    ).toBeTruthy()
    expect(field()).toBeNull()
    expect(takeOver()).toBeTruthy()
  })

  it('shows the composer once the owner takes over', async () => {
    renderPane(SUPERVISED)
    await opened()

    fireEvent.click(await screen.findByRole('button', { name: 'Take over' }))

    expect(await screen.findByRole('textbox')).toBeTruthy()
    expect(screen.queryByText('Reading as Hermes (read only)')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Take over' })).toBeNull()
  })

  it('tracks bot_taken_over once, with the room, when the owner takes over', async () => {
    const { analytics } = renderPane(SUPERVISED)
    await opened()
    const taken = (): unknown[] =>
      analytics.events.filter(event => event.name === 'bot_taken_over')
    expect(taken()).toEqual([])

    fireEvent.click(await screen.findByRole('button', { name: 'Take over' }))
    await screen.findByRole('textbox')

    expect(taken()).toEqual([
      { name: 'bot_taken_over', roomId: ROOM, input: 'pointer' }
    ])
  })

  it('reads only again in another room: taking over one room does not unlock the others', async () => {
    const pane = renderPane(SUPERVISED)
    await opened()
    fireEvent.click(await screen.findByRole('button', { name: 'Take over' }))
    await screen.findByRole('textbox')

    pane.reopen()

    expect(
      await screen.findByText('Reading as Hermes (read only)')
    ).toBeTruthy()
    expect(field()).toBeNull()
  })

  it('has no read-only bar for a person', async () => {
    renderPane({ ...SUPERVISED, isSupervised: false })

    await opened()
    expect(await screen.findByRole('textbox')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Take over' })).toBeNull()
  })
})

describe('the header of a room with a bot account', () => {
  it('tells a person that the owner of the bot can read the conversation', async () => {
    renderPane({ room: channel(), info: anInfo(), memberIds: [ME, HERMES] })

    await opened()
    expect(await screen.findByText(OWNER_LINE)).toBeTruthy()
  })

  it.each([
    ['no bot', [ME, PEER]],
    ['the assistant of twake-harness (@bot_)', [ME, '@bot_alice:test']],
    ['a bridge bot (_bot)', [ME, '@cs_bridge_bot:test']],
    ['a person whose server is named bot', [ME, '@alice:bot.org']],
    // Only the bots of this server are bot accounts of an owner (D943)
    ['a @bot. account of another server', [ME, '@bot.alice.hermes:other.org']]
  ])('says nothing with %s', async (_name, memberIds) => {
    renderPane({ room: channel(), info: anInfo(), memberIds })

    await opened()
    await new Promise(resolve => setTimeout(resolve, 50))
    expect(screen.queryByText(OWNER_LINE)).toBeNull()
  })

  it('says nothing on the supervised account itself: its owner already reads', async () => {
    renderPane({
      room: channel(),
      info: anInfo(),
      memberIds: [ME, HERMES],
      isSupervised: true,
      ownName: 'Hermes'
    })

    await opened()
    await new Promise(resolve => setTimeout(resolve, 50))
    expect(screen.queryByText(OWNER_LINE)).toBeNull()
  })
})
