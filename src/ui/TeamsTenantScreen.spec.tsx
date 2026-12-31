/** @jest-environment jsdom */
import { fireEvent, render, screen } from '@testing-library/react'

import { type AppConfig } from '@/app/config'
import { I18nProvider } from '@/app/i18n'
import { reloadPage } from '@/app/reloadPage'
import { isTeamsTab } from '@/app/teamsTab'
import { themed } from '@/test/renderWithTheme'

import { TeamsTenantScreen } from './TeamsTenantScreen'

jest.mock('@/app/reloadPage', () => ({ reloadPage: jest.fn() }))
jest.mock('@/app/teamsTab', () => ({ isTeamsTab: jest.fn() }))

beforeEach(() => {
  jest.mocked(isTeamsTab).mockReturnValue(true)
})

function show(
  account: string | null,
  supportUrl: string | null = 'https://support.test/chat'
): void {
  const config = {
    supportUrl,
    teamsTenant: { account, isServed: false, signInCode: null }
  } as AppConfig
  render(
    themed(
      <I18nProvider lang="en">
        <TeamsTenantScreen config={config} />
      </I18nProvider>
    )
  )
}

describe('the tab of an organization that is not connected', () => {
  it('says who can have it connected, and where to contact us, outside Teams', () => {
    show('tenant/person')

    expect(
      screen.getByRole('heading', {
        name: 'Your organization is not connected to Twake Chat yet'
      })
    ).toBeTruthy()
    expect(screen.getByText(/Microsoft 365 administrator/)).toBeTruthy()
    const contact = screen.getByRole('link', {
      name: 'Contact us on support.test'
    })
    expect(contact.getAttribute('href')).toBe('https://support.test/chat')
    expect(contact.getAttribute('target')).toBe('_blank')
  })

  it('says to accept the request when Teams did not name the organization', () => {
    show(null)

    expect(
      screen.getByRole('heading', {
        name: 'Teams did not say which organization you belong to'
      })
    ).toBeTruthy()
    expect(screen.getByText(/accept the request that Teams shows/)).toBeTruthy()
  })

  it('checks again on a click', () => {
    show('tenant/person')

    fireEvent.click(screen.getByRole('button', { name: 'Check again' }))
    expect(reloadPage).toHaveBeenCalledTimes(1)
  })

  it('says outside Teams where Chat opens, with nothing to check again', () => {
    jest.mocked(isTeamsTab).mockReturnValue(false)
    show(null)

    expect(
      screen.getByRole('heading', {
        name: 'This address only works in Microsoft Teams'
      })
    ).toBeTruthy()
    expect(screen.getByText(/Open Twake Chat from Teams/)).toBeTruthy()
    expect(screen.queryByRole('button')).toBe(null)
  })

  it('has no link where the deployment names no support page', () => {
    show('tenant/person', null)

    expect(screen.queryByRole('link')).toBe(null)
  })
})
