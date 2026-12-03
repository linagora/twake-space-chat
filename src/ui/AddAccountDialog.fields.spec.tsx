/** @jest-environment jsdom */
import { fireEvent, screen } from '@testing-library/react'

import { type LoginChoices } from '@/app/session'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { renderInChatApp } from '@/test/renderInChatApp'

import { AddAccountDialog } from './AddAccountDialog'

/*
 * Need of 2026-12-03 (Emil audit, mobile-native §4): a phone keyboard
 * capitalises the first letter, corrects words and underlines what it does
 * not know. The name of a server (« matrix.example.org ») and a user name
 * are neither sentences nor words: « Matrix.example.org » is a wrong server.
 * Both fields turn that off, and the server field offers the keyboard of
 * addresses.
 */

const CHOICES: LoginChoices = {
  homeserverUrl: 'https://zorghs.test',
  serverName: 'zorghs.test',
  user: null,
  sso: null,
  hasPassword: true,
  warnings: []
}

jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key, lang: 'en' })
}))
jest.mock('@/app/session', () => ({
  MAX_ACCOUNTS: 5,
  useSession: () => ({
    discoverLogin: () => Promise.resolve(CHOICES),
    addAccountWithSso: () => new Promise(() => undefined),
    addAccountWithPassword: () => new Promise(() => undefined)
  })
}))

const expectNoHelpOfTheKeyboard = (field: HTMLElement): void => {
  expect({
    autocapitalize: field.getAttribute('autocapitalize'),
    autocorrect: field.getAttribute('autocorrect'),
    spellcheck: field.getAttribute('spellcheck')
  }).toEqual({
    autocapitalize: 'none',
    autocorrect: 'off',
    spellcheck: 'false'
  })
}

function renderDialog(): void {
  renderInChatApp(
    <AddAccountDialog onClose={() => undefined} />,
    new InMemoryChatRepository({})
  )
}

describe('AddAccountDialog, the keyboard of a phone', () => {
  it('does not capitalise, correct or underline the server', () => {
    renderDialog()

    expectNoHelpOfTheKeyboard(screen.getByTestId('add-account-server'))
  })

  it('offers the keyboard of addresses for the server', () => {
    renderDialog()

    expect(
      screen.getByTestId('add-account-server').getAttribute('inputmode')
    ).toBe('url')
  })

  it('does not capitalise, correct or underline the user name', async () => {
    renderDialog()
    fireEvent.change(screen.getByTestId('add-account-server'), {
      target: { value: 'zorghs.test' }
    })
    fireEvent.click(screen.getByRole('button', { name: 'accounts.continue' }))

    expectNoHelpOfTheKeyboard(await screen.findByTestId('add-account-user'))
  })
})
