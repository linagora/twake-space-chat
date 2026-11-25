/** @jest-environment jsdom */
// « Send an e-mail » of a profile is counted as `profile_email_opened` (D65);
// the addresses of a message have their own event (`email_address_used`),
// and this one must stay as it was for the profile. Without Twake Mail, the
// mail app of the device opens. `t` answers its key.
import { fireEvent, screen } from '@testing-library/react'

import { MenuList } from '@linagora/twake-mui'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { type Contact } from '@/domain/contact'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { renderInChatApp } from '@/test/renderInChatApp'

import { ContactCard } from './ContactCard'
import { EmailMenuItem } from './PersonCard'

jest.mock('react-router', () => ({
  useSearchParams: () => [new URLSearchParams(), () => undefined],
  useNavigate: () => () => undefined,
  useLocation: () => ({ pathname: '/' })
}))
jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key, lang: 'en' })
}))

const bob: Contact = {
  userId: '@bob:localhost',
  displayName: 'Bob',
  firstName: 'Bob',
  lastName: '',
  avatarUrl: null,
  emails: ['bob@example.org'],
  phones: []
}

const opened = (analytics: InMemoryAnalytics): unknown[] =>
  analytics.events.filter(
    event =>
      event.name === 'profile_email_opened' ||
      event.name === 'email_address_used'
  )

let open: jest.SpyInstance

beforeEach(() => {
  open = jest.spyOn(window, 'open').mockImplementation(() => null)
})
afterEach(() => {
  jest.restoreAllMocks()
})

describe('« Send an e-mail » of a profile', () => {
  it.each([
    [
      'the card of the person',
      <ContactCard key="card" userId="@bob:localhost" person={bob} />,
      'button'
    ],
    [
      'the menu of a direct message',
      <MenuList key="menu">
        <EmailMenuItem email="bob@example.org" onDone={() => undefined} />
      </MenuList>,
      'menuitem'
    ]
  ] as const)(
    'is counted as an e-mail opened from a profile, from %s',
    (_case, ui, role) => {
      const analytics = new InMemoryAnalytics()
      renderInChatApp(
        ui,
        new InMemoryChatRepository({}),
        undefined,
        { twakeMailUrl: null },
        { analytics }
      )

      fireEvent.click(screen.getByRole(role, { name: 'profile.sendEmail' }))

      expect(open).toHaveBeenCalledWith(
        'mailto:bob@example.org',
        '_blank',
        'noopener'
      )
      expect(opened(analytics)).toEqual([
        {
          name: 'profile_email_opened',
          hasTwakeMail: false,
          isInWindow: false,
          input: 'pointer'
        }
      ])
    }
  )
})
