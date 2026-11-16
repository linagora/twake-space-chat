/** @jest-environment jsdom */
// #1256 (Taisiya, 2026-11-16): changing « Who can see my e-mail and phone »
// made the list of Profile info jump. The three choices keep their place
// while the choice is saved and read again.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, screen, waitFor } from '@testing-library/react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { type ContactsVisibilityStore } from '@/application/ports/ContactsVisibility'
import { createChatApp } from '@/app/createChatApp'
import { type ContactsVisibility } from '@/domain/contactsVisibility'
import { type Result } from '@/domain/result'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'
import { renderWithTheme } from '@/test/renderWithTheme'

import { ContactsVisibilitySetting } from './ContactsVisibilitySetting'
import { ChatAppProvider } from './chatAppContext'
import { showToast } from './toasts'

jest.mock('./toasts', () => ({ showToast: jest.fn() }))
jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key, lang: 'en' })
}))

/** A ToM whose answers the test holds back or fails. */
class ControlledStore implements ContactsVisibilityStore {
  stored: ContactsVisibility = 'contacts'
  /** The next reads answer null, as ToM does when it cannot answer. */
  failReads = false
  /** The save waits for this to be called. */
  releaseSave: () => void = () => undefined
  holdSave = false
  /** The save is refused (`ok: false`) or throws. */
  saveOutcome: 'ok' | 'refused' | 'throws' = 'ok'

  fetch(): Promise<ContactsVisibility | null> {
    return Promise.resolve(this.failReads ? null : this.stored)
  }

  async save(
    visibility: ContactsVisibility
  ): Promise<Result<'request_failed'>> {
    if (this.holdSave) {
      await new Promise<void>(resolve => {
        this.releaseSave = resolve
      })
    }
    if (this.saveOutcome === 'throws') throw new Error('network down')
    if (this.saveOutcome === 'refused') {
      return { ok: false, error: 'request_failed' }
    }
    this.stored = visibility
    return { ok: true }
  }
}

function renderSetting(store: ContactsVisibilityStore): void {
  const app = createChatApp({
    ...chatPorts(new InMemoryChatRepository({})),
    roomManagement: new InMemoryRoomManagement(),
    encryption: new InMemoryEncryption({ validKey: 'k' }),
    verification: new InMemoryEncryption({ validKey: 'k' }),
    analytics: new InMemoryAnalytics(),
    contactsVisibility: store
  })
  renderWithTheme(
    <QueryClientProvider client={new QueryClient()}>
      <ChatAppProvider
        value={{ app, accountKey: '@a:localhost', userId: '@a:localhost' }}
      >
        <ContactsVisibilitySetting />
      </ChatAppProvider>
    </QueryClientProvider>
  )
}

const choice = (name: string): HTMLInputElement =>
  screen.getByRole('radio', { name }) as HTMLInputElement

describe('ContactsVisibilitySetting, the list does not jump (#1256)', () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  it('shows the saved choice', async () => {
    renderSetting(new ControlledStore())

    await waitFor(() => {
      expect(choice('contactsVisibility.contacts').checked).toBe(true)
    })
    expect(screen.getAllByRole('radio')).toHaveLength(3)
  })

  it('checks the new choice at once, before ToM has answered', async () => {
    const store = new ControlledStore()
    store.holdSave = true
    renderSetting(store)
    await screen.findByRole('radiogroup')

    fireEvent.click(choice('contactsVisibility.public'))

    expect(choice('contactsVisibility.public').checked).toBe(true)
    store.releaseSave()
  })

  it('keeps the three choices on screen when the value cannot be read again', async () => {
    const store = new ControlledStore()
    renderSetting(store)
    await screen.findByRole('radiogroup')

    store.failReads = true
    fireEvent.click(choice('contactsVisibility.private'))
    // Let the save and the new reading settle
    await waitFor(() => {
      expect(store.stored).toBe('private')
    })
    await new Promise(resolve => setTimeout(resolve, 50))

    expect(screen.getAllByRole('radio')).toHaveLength(3)
  })

  it('puts the old choice back and tells so when ToM refuses the save', async () => {
    const store = new ControlledStore()
    store.saveOutcome = 'refused'
    renderSetting(store)
    await screen.findByRole('radiogroup')

    fireEvent.click(choice('contactsVisibility.public'))

    await waitFor(() => {
      expect(choice('contactsVisibility.contacts').checked).toBe(true)
    })
    expect(choice('contactsVisibility.public').checked).toBe(false)
    expect(showToast).toHaveBeenCalledWith(
      expect.objectContaining({
        message: 'contactsVisibility.failed',
        isError: true
      })
    )
  })

  it('puts the old choice back and tells so when the save fails', async () => {
    const store = new ControlledStore()
    store.saveOutcome = 'throws'
    renderSetting(store)
    await screen.findByRole('radiogroup')

    fireEvent.click(choice('contactsVisibility.private'))

    await waitFor(() => {
      expect(showToast).toHaveBeenCalledWith(
        expect.objectContaining({
          message: 'contactsVisibility.failed',
          isError: true
        })
      )
    })
    expect(choice('contactsVisibility.contacts').checked).toBe(true)
  })

  it('shows the new choice, with no toast, once the save went through even if the re-read answers nothing', async () => {
    const store = new ControlledStore()
    renderSetting(store)
    await screen.findByRole('radiogroup')

    store.failReads = true
    fireEvent.click(choice('contactsVisibility.private'))
    await waitFor(() => {
      expect(store.stored).toBe('private')
    })
    await new Promise(resolve => setTimeout(resolve, 50))

    expect(choice('contactsVisibility.private').checked).toBe(true)
    expect(showToast).not.toHaveBeenCalled()
  })
})
