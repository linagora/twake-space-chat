/** @jest-environment jsdom */
import { fireEvent, screen, waitFor } from '@testing-library/react'

import { type LoginChoices } from '@/app/session'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { renderInChatApp } from '@/test/renderInChatApp'

import { AddAccountDialog } from './AddAccountDialog'

/*
 * Need of 2026-11-11: Enter that confirms an IME candidate (CJK keyboards:
 * isComposing true, keyCode 229) must not submit; a plain Enter still does.
 */

const CHOICES: LoginChoices = {
  homeserverUrl: 'https://zorghs.test',
  serverName: 'zorghs.test',
  user: 'zed',
  sso: null,
  hasPassword: true,
  warnings: []
}

const mockDiscover = jest.fn()
const mockAddWithPassword = jest.fn()

jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key, lang: 'en' })
}))
jest.mock('@/app/session', () => ({
  MAX_ACCOUNTS: 5,
  useSession: () => ({
    discoverLogin: mockDiscover,
    addAccountWithSso: () => new Promise(() => undefined),
    addAccountWithPassword: mockAddWithPassword
  })
}))

const ENTER = { key: 'Enter', code: 'Enter', keyCode: 13 }
const COMPOSING_ENTER = { ...ENTER, keyCode: 229, isComposing: true }
// Chrome and Firefox: isComposing alone, no keyCode 229
const COMPOSING_ONLY_ENTER = { key: 'Enter', code: 'Enter', isComposing: true }
// Safari: compositionend came first, so isComposing is already false
const SAFARI_CONFIRM_ENTER = { ...ENTER, keyCode: 229, isComposing: false }

function renderDialog(): void {
  renderInChatApp(
    <AddAccountDialog onClose={() => undefined} initialServer="zorghs.test" />,
    new InMemoryChatRepository({})
  )
}

beforeEach(() => {
  mockDiscover.mockReset().mockResolvedValue(CHOICES)
  mockAddWithPassword.mockReset().mockReturnValue(new Promise(() => undefined))
})

describe('AddAccountDialog, Enter and the IME', () => {
  it('Enter in the server field continues', async () => {
    renderDialog()

    fireEvent.keyDown(screen.getByTestId('add-account-server'), ENTER)

    await waitFor(() => {
      expect(mockDiscover).toHaveBeenCalledTimes(1)
    })
  })

  it('Enter that confirms an IME candidate in the server field does not continue', async () => {
    renderDialog()

    fireEvent.keyDown(screen.getByTestId('add-account-server'), COMPOSING_ENTER)

    await new Promise(resolve => setTimeout(resolve, 20))
    expect(mockDiscover).not.toHaveBeenCalled()
  })

  it('Chrome/Firefox: Enter with isComposing true and no keyCode 229 in the server field does not continue', async () => {
    renderDialog()

    fireEvent.keyDown(
      screen.getByTestId('add-account-server'),
      COMPOSING_ONLY_ENTER
    )

    await new Promise(resolve => setTimeout(resolve, 20))
    expect(mockDiscover).not.toHaveBeenCalled()
  })

  it('Safari: Enter that confirms an IME candidate (keyCode 229, isComposing false) in the server field does not continue', async () => {
    renderDialog()

    fireEvent.keyDown(
      screen.getByTestId('add-account-server'),
      SAFARI_CONFIRM_ENTER
    )

    await new Promise(resolve => setTimeout(resolve, 20))
    expect(mockDiscover).not.toHaveBeenCalled()
  })

  async function toPasswordStep(): Promise<HTMLElement> {
    renderDialog()
    fireEvent.click(screen.getByRole('button', { name: 'accounts.continue' }))
    const password = await screen.findByTestId('add-account-password')
    fireEvent.change(password, { target: { value: 'hunter2' } })
    return password
  }

  it('Enter in the password field signs in', async () => {
    const password = await toPasswordStep()

    fireEvent.keyDown(password, ENTER)

    await waitFor(() => {
      expect(mockAddWithPassword).toHaveBeenCalledTimes(1)
    })
  })

  it('Enter that confirms an IME candidate in the password field does not sign in', async () => {
    const password = await toPasswordStep()

    fireEvent.keyDown(password, COMPOSING_ENTER)

    await new Promise(resolve => setTimeout(resolve, 20))
    expect(mockAddWithPassword).not.toHaveBeenCalled()
  })

  it('Chrome/Firefox: Enter with isComposing true and no keyCode 229 in the password field does not sign in', async () => {
    const password = await toPasswordStep()

    fireEvent.keyDown(password, COMPOSING_ONLY_ENTER)

    await new Promise(resolve => setTimeout(resolve, 20))
    expect(mockAddWithPassword).not.toHaveBeenCalled()
  })

  it('Safari: Enter that confirms an IME candidate (keyCode 229, isComposing false) in the password field does not sign in', async () => {
    const password = await toPasswordStep()

    fireEvent.keyDown(password, SAFARI_CONFIRM_ENTER)

    await new Promise(resolve => setTimeout(resolve, 20))
    expect(mockAddWithPassword).not.toHaveBeenCalled()
  })
})
