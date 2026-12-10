/** @jest-environment jsdom */
import { screen } from '@testing-library/react'

import { type Device } from '@/domain/encryption'
import { renderWithTheme } from '@/test/renderWithTheme'

import { DeviceRow } from './DeviceRow'

jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key, lang: 'en' })
}))

const other: Device = {
  id: 'ABCDEF',
  name: 'Firefox on a very long named workstation',
  lastSeenAt: null,
  isCurrent: false,
  isVerified: false,
  hasEncryption: true,
  isBlocked: false
}

// D632: Verify, Block and Sign out (in German, « Verifizieren », « Blockieren »,
// « Abmelden ») do not fit beside each other on a 320 px phone: they wrap
// under one another rather than go past the edge.
describe('DeviceRow, the actions of another device', () => {
  it('wraps its three actions when the row is too narrow for them', () => {
    renderWithTheme(
      <DeviceRow
        device={other}
        onRename={jest.fn()}
        onVerify={jest.fn()}
        onBlock={jest.fn()}
        onSignOut={jest.fn()}
      />
    )

    const verify = screen.getByTestId('device-verify')
    expect(screen.getByTestId('device-block')).toBeTruthy()
    expect(screen.getByTestId('device-sign-out')).toBeTruthy()
    const actions = verify.parentElement
    if (!actions) throw new Error('no group of actions')
    expect(actions.contains(screen.getByTestId('device-sign-out'))).toBe(true)
    expect(getComputedStyle(actions).flexWrap).toBe('wrap')
  })
})
