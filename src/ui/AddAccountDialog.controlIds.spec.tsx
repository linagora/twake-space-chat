/** @jest-environment jsdom */
import { fireEvent, screen } from '@testing-library/react'

import { type LoginChoices } from '@/app/session'
import { idsNamingPeople } from '@/test/controlIds'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { renderInChatApp } from '@/test/renderInChatApp'

import { AddAccountDialog } from './AddAccountDialog'
import { resolveClickTarget } from './analyticsCapture'

/*
 * Need of 2026-11-09 (Clément): « every button is tracked », by a static id
 * that never names a person, a room or anything a server chose. The sign-in
 * providers of a homeserver are its own (`/login`): a click on one is told
 * by one id for all of them, never by the id the server gave its provider.
 */

// Lowercase letters and a dash: an id built from them would pass as static
const PROVIDERS = [
  { id: 'oidc-zorgidp', name: 'Zorg' },
  { id: 'oidc-quillonidp', name: 'Quillon' }
]
const CHOICES: LoginChoices = {
  homeserverUrl: 'https://zorghs.test',
  serverName: 'zorghs.test',
  user: null,
  sso: { identityProviders: PROVIDERS },
  hasPassword: false,
  warnings: []
}

jest.mock('./useI18n', () => ({
  useI18n: () => ({
    t: (key: string, params?: object) =>
      params ? `${key} ${JSON.stringify(params)}` : key,
    lang: 'en'
  })
}))
jest.mock('@/app/session', () => ({
  MAX_ACCOUNTS: 5,
  useSession: () => ({
    discoverLogin: () => Promise.resolve(CHOICES),
    addAccountWithSso: () => new Promise(() => undefined),
    addAccountWithPassword: () => new Promise(() => undefined)
  })
}))

/** The buttons of the providers, once the server is named. */
async function providerButtons(): Promise<HTMLElement[]> {
  renderInChatApp(
    <AddAccountDialog onClose={() => undefined} initialServer="zorghs.test" />,
    new InMemoryChatRepository({})
  )
  fireEvent.click(screen.getByRole('button', { name: 'accounts.continue' }))
  return screen.findAllByRole('button', { name: /accounts\.signInWith/ })
}

describe('the sign-in providers of an added account', () => {
  it('a click on any provider is told by one static id', async () => {
    const buttons = await providerButtons()
    expect(buttons).toHaveLength(2)

    const targets = buttons.map(button => resolveClickTarget(button)?.target)

    // Its own, not the one of the dialog around it
    for (const button of buttons) {
      expect(button.closest('[data-testid]')).toBe(button)
    }
    expect(targets[0]).not.toBe('unknown')
    expect(new Set(targets).size).toBe(1)
  })

  it('no test id holds the id a server gave its provider', async () => {
    await providerButtons()

    expect(idsNamingPeople(document.body, ['zorgidp', 'quillonidp'])).toEqual(
      []
    )
  })
})
