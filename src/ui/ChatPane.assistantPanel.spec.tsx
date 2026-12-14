/** @jest-environment jsdom */
import { fireEvent, screen } from '@testing-library/react'

import { aMessage } from '@/test/builders'
import { routerState } from '@/test/chatPaneMocks'
import type * as Mocks from '@/test/chatPaneMocks'
import {
  ASSISTANT_ROOM,
  DIRECT,
  anInfo,
  channel,
  opened,
  renderPane,
  setUpChatPaneSpec
} from '@/test/chatPaneSpec'

/*
 * A button of the header opens Twake Assistant beside the room, on its
 * messages. Only where the assistant may read them: a clear room, in Chat on
 * its own, with the stack of the workplace, and not in the room of the
 * assistant of the user itself.
 */

jest.mock(
  'react-router',
  () => jest.requireActual<typeof Mocks>('@/test/chatPaneMocks').routerMock
)
jest.mock(
  './useI18n',
  () => jest.requireActual<typeof Mocks>('@/test/chatPaneMocks').i18nMock
)

setUpChatPaneSpec()

const hello = aMessage({ id: '$hello', text: 'hello there' })
const CLEAR = {
  room: channel(),
  info: anInfo(),
  messages: [hello],
  hasAssistantPanel: true
}
const button = (): HTMLElement | null =>
  screen.queryByTestId('header-assistant-panel')

describe('the button of the assistant in the header of a room', () => {
  it('is in the header of a clear channel', async () => {
    renderPane(CLEAR)
    await opened()

    expect(button()).not.toBeNull()
    expect(screen.getByTestId('pane-header').contains(button())).toBe(true)
  })

  it('is in the header of a clear direct message', async () => {
    renderPane({ ...DIRECT, hasAssistantPanel: true, messages: [hello] })
    await opened('Peer')

    expect(button()).not.toBeNull()
  })

  it('is a button with a name', async () => {
    renderPane(CLEAR)
    await opened()

    expect(button()?.tagName).toBe('BUTTON')
    expect(
      button()?.getAttribute('aria-label') ?? button()?.textContent
    ).toBeTruthy()
  })

  it('shows that the assistant is closed', async () => {
    const { assistantPanel } = renderPane(CLEAR)
    await opened()

    expect(button()?.getAttribute('aria-pressed')).toBe('false')
    // Nothing is sent to the assistant before the user asks for it
    expect(assistantPanel.shown).toEqual([])
  })

  it('shows that the assistant is open while it is', async () => {
    renderPane(CLEAR, { isAssistantOpen: true })
    await opened()

    expect(button()?.getAttribute('aria-pressed')).toBe('true')
  })

  it('opens or closes the assistant on a click', async () => {
    const onToggleAssistant = jest.fn()
    renderPane(CLEAR, { onToggleAssistant })
    await opened()

    fireEvent.click(screen.getByTestId('header-assistant-panel'))

    expect(onToggleAssistant).toHaveBeenCalledTimes(1)
    expect(button()?.hasAttribute('disabled')).toBe(false)
  })

  it('is not there without the stack of the workplace', async () => {
    renderPane({ ...CLEAR, hasAssistantPanel: false })
    await opened()

    expect(button()).toBeNull()
  })

  it('is not there in an encrypted room, whatever the switch of the Scribe says', async () => {
    renderPane({
      ...CLEAR,
      room: channel({ isEncrypted: true }),
      hasScribe: true
    })
    await opened()

    expect(button()).toBeNull()
  })

  it('is not there in an encrypted direct message', async () => {
    renderPane({
      ...DIRECT,
      room: { ...DIRECT.room, isEncrypted: true } as never,
      hasAssistantPanel: true
    })
    await opened('Peer')

    expect(button()).toBeNull()
  })

  it('is not there inside Twake Space, which has its own', async () => {
    // The frame of Twake Space loads the room under /embed/
    routerState.pathname = '/embed/rooms/!room:test'
    renderPane(CLEAR, { isEmbedded: true })
    await opened()

    expect(button()).toBeNull()
  })

  it('is not there in the room of the assistant of the user', async () => {
    renderPane({ ...ASSISTANT_ROOM, hasAssistantPanel: true })
    await opened('Assistant')

    expect(button()).toBeNull()
  })
})
