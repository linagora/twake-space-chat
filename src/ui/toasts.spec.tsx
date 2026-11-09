/** @jest-environment jsdom */
import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import { type ReactElement } from 'react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'
import { renderWithTheme, themed } from '@/test/renderWithTheme'

import { DeletedChatNotice, announceDeletedChat } from './DeletedChatNotice'
import { ToastHost, showActionFailed, showToast } from './toasts'
import { type Translate } from './useI18n'

// A toast of information goes on a click elsewhere, as MUI does; one that
// stays until closed (an error, or one with an action) ignores that click,
// so that its message or its Undo is not lost, and Escape closes it
// (WCAG 2.2.1, D636)

jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key, lang: 'en' })
}))

// The path of the router, which DeletedChatNotice follows
let mockPathname = '/rooms'
jest.mock('react-router', () => ({
  useLocation: () => ({ pathname: mockPathname })
}))

async function showAndSettle(
  toast: Parameters<typeof showToast>[0]
): Promise<void> {
  renderWithTheme(<ToastHost />)
  act(() => {
    showToast(toast)
  })
  await screen.findByText(toast.message)
  // MUI listens for a click elsewhere only once the toast has mounted
  await act(async () => {
    await new Promise(resolve => setTimeout(resolve, 0))
  })
}

describe('a toast and a click elsewhere', () => {
  it('a toast of information closes on a click elsewhere', async () => {
    await showAndSettle({ message: 'Link copied' })
    fireEvent.click(document.body)
    await waitFor(() => {
      expect(screen.queryByText('Link copied')).toBe(null)
    })
  })

  it('an error stays after a click elsewhere', async () => {
    await showAndSettle({ message: 'Could not leave', isError: true })
    fireEvent.click(document.body)
    await act(async () => {
      await new Promise(resolve => setTimeout(resolve, 50))
    })
    expect(screen.queryByText('Could not leave')).not.toBe(null)
  })

  it('a toast with an action stays after a click elsewhere', async () => {
    await showAndSettle({
      message: 'Chat deleted',
      action: close => (
        <button type="button" onClick={close}>
          Undo
        </button>
      )
    })
    fireEvent.click(document.body)
    await act(async () => {
      await new Promise(resolve => setTimeout(resolve, 50))
    })
    expect(screen.queryByText('Chat deleted')).not.toBe(null)
    expect(screen.queryByRole('button', { name: 'Undo' })).not.toBe(null)
  })

  it('an error closes with Escape', async () => {
    await showAndSettle({ message: 'Could not leave', isError: true })
    fireEvent.keyDown(document, { key: 'Escape' })
    await waitFor(() => {
      expect(screen.queryByText('Could not leave')).toBe(null)
    })
  })
})

// « Chat deleted » belongs to the list it was said in: opening a room closes
// it, a toast of another kind stays (D374, D636)
describe('« Chat deleted » and opening a room', () => {
  const t = ((key: string) =>
    key === 'header.deleted' ? 'Chat deleted' : key) as Translate
  const app = createChatApp({
    ...chatPorts(new InMemoryChatRepository({})),
    roomManagement: new InMemoryRoomManagement(),
    encryption: new InMemoryEncryption({ validKey: 'k' }),
    verification: new InMemoryEncryption({ validKey: 'k' }),
    analytics: new InMemoryAnalytics()
  })

  it('opening a room closes « Chat deleted » and keeps a toast of another kind', async () => {
    mockPathname = '/rooms'
    // A new element each time, so that React renders it again
    const ui = (): ReactElement => (
      <>
        <DeletedChatNotice />
        <ToastHost />
      </>
    )
    const { rerender } = renderWithTheme(ui())
    act(() => {
      announceDeletedChat(app, '!gone:x', t)
      showToast({ message: 'Link copied' })
    })
    expect(await screen.findByText('Chat deleted')).not.toBe(null)
    // The user opens a room
    mockPathname = '/rooms/!a:x'
    rerender(themed(ui()))
    expect(await screen.findByText('Link copied')).not.toBe(null)
    expect(screen.queryByText('Chat deleted')).toBe(null)
  })
})

// Toasts show one at a time, in the order they were asked for: a toast that
// stays until closed keeps its place (D636)
describe('two toasts in a row', () => {
  it('the second waits, and closing the first shows it', async () => {
    renderWithTheme(<ToastHost />)
    act(() => {
      showToast({ message: 'Could not leave', isError: true })
      showToast({ message: 'Could not mute', isError: true })
    })
    expect(await screen.findByText('Could not leave')).not.toBe(null)
    expect(screen.queryByText('Could not mute')).toBe(null)
    fireEvent.click(screen.getByRole('button', { name: 'common.close' }))
    expect(await screen.findByText('Could not mute')).not.toBe(null)
    expect(screen.queryByText('Could not leave')).toBe(null)
  })
})

// « The action failed: <reason> » for an action with no place of its own to
// say it: an error, which stays until closed (D636)
describe('an action that failed', () => {
  const t = ((key: string, options?: Record<string, unknown>) => {
    if (key === 'chat.actionFailed')
      return `The action failed: ${String(options?.reason)}`
    if (key === 'errors.forbidden') return 'you are not allowed'
    return key
  }) as Translate

  it('says why, and stays until closed', async () => {
    renderWithTheme(<ToastHost />)
    act(() => {
      showActionFailed(t, 'forbidden', 'leave-failed')
    })
    const toast = await screen.findByTestId('leave-failed')
    expect(toast.textContent).toContain(
      'The action failed: you are not allowed'
    )
    // MUI listens for a click elsewhere only once the toast has mounted
    await act(async () => {
      await new Promise(resolve => setTimeout(resolve, 0))
    })
    fireEvent.click(document.body)
    await act(async () => {
      await new Promise(resolve => setTimeout(resolve, 50))
    })
    expect(
      screen.queryByText('The action failed: you are not allowed')
    ).not.toBe(null)
    fireEvent.click(screen.getByRole('button', { name: 'common.close' }))
    await waitFor(() => {
      expect(screen.queryByText('The action failed: you are not allowed')).toBe(
        null
      )
    })
  })
})
