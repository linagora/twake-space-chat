/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, screen, within } from '@testing-library/react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { type Device } from '@/domain/encryption'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'
import { renderWithTheme } from '@/test/renderWithTheme'

import { SecuritySettings } from './SecuritySettings'
import { ChatAppProvider } from './chatAppContext'

jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key, lang: 'en' })
}))

// Need of 2026-11-14 (Clément): « NSE », the session of the iOS notification
// service extension of the Twake mobile app, sat among the devices with a
// Verify button that did nothing: a background process can neither show nor
// answer a verification. It goes to a folded group of its own.
const GROUP = /^devices\.notificationServices/

const device = (
  id: string,
  name: string | null,
  rest: Partial<Device> = {}
): Device =>
  ({
    id,
    name,
    lastSeenAt: null,
    isCurrent: false,
    isVerified: false,
    hasEncryption: true,
    isBlocked: false,
    ...rest
  }) satisfies Device

function setup(devices: Device[]): InMemoryEncryption {
  const encryption = new InMemoryEncryption({ validKey: 'k' })
  encryption.devices = devices
  const app = createChatApp({
    ...chatPorts(new InMemoryChatRepository({})),
    roomManagement: new InMemoryRoomManagement(),
    encryption,
    verification: encryption,
    analytics: new InMemoryAnalytics()
  })
  renderWithTheme(
    <QueryClientProvider client={new QueryClient()}>
      <ChatAppProvider
        value={{ app, accountKey: '@a:localhost', userId: '@a:localhost' }}
      >
        <SecuritySettings />
      </ChatAppProvider>
    </QueryClientProvider>
  )
  return encryption
}

const THIS_BROWSER = device('CURRENT', 'Twake Chat (Chrome on Mac)', {
  isCurrent: true,
  isVerified: true
})
const LAPTOP = device('LAPTOP', 'Chrome on Mac')
const NSE = device('BGSESSION', 'NSE')

describe('SecuritySettings, the notification services among the devices', () => {
  it('keeps a device named « NSE » out of the list of the devices', async () => {
    setup([THIS_BROWSER, LAPTOP, NSE])

    const list = await screen.findByTestId('device-list')
    expect(await within(list).findByText('Chrome on Mac')).toBeTruthy()
    expect(within(list).queryByText(/BGSESSION/)).toBeNull()
    expect(within(list).queryByText('NSE')).toBeNull()
    expect(within(list).getAllByTestId('device')).toHaveLength(2)
  })

  it('offers « Notification services » as a folded group, closed until it is asked', async () => {
    setup([THIS_BROWSER, LAPTOP, NSE])

    const group = await screen.findByRole('button', { name: GROUP })
    expect(group.getAttribute('aria-expanded')).toBe('false')
    expect(screen.queryByTestId('notification-device-list')).toBeNull()
    expect(screen.queryByText('NSE')).toBeNull()
  })

  it('shows the device and why it cannot be verified once the group is opened', async () => {
    setup([THIS_BROWSER, LAPTOP, NSE])

    const group = await screen.findByRole('button', { name: GROUP })
    fireEvent.click(group)

    expect(group.getAttribute('aria-expanded')).toBe('true')
    const list = screen.getByTestId('notification-device-list')
    expect(within(list).getByText('NSE')).toBeTruthy()
    // « Background services of your phone's notifications. They cannot be verified. »
    expect(screen.getByText('devices.notificationServicesHelp')).toBeTruthy()
  })

  it('offers no Verify button on a notification service, though it published keys', async () => {
    setup([THIS_BROWSER, NSE])

    fireEvent.click(await screen.findByRole('button', { name: GROUP }))
    const row = within(
      screen.getByTestId('notification-device-list')
    ).getByTestId('device')

    expect(within(row).queryByTestId('device-verify')).toBeNull()
  })

  it('still lets the user rename, block and sign out a notification service', async () => {
    setup([THIS_BROWSER, NSE])

    fireEvent.click(await screen.findByRole('button', { name: GROUP }))
    const row = within(
      screen.getByTestId('notification-device-list')
    ).getByTestId('device')

    expect(within(row).getByTestId('device-rename')).toBeTruthy()
    expect(within(row).getByTestId('device-block')).toBeTruthy()
    expect(within(row).getByTestId('device-sign-out')).toBeTruthy()
  })

  it('tells the notification services of every spelling from the others', async () => {
    setup([
      THIS_BROWSER,
      device('A', 'Twake NSE'),
      device('B', 'nse'),
      device('C', 'Defense')
    ])

    fireEvent.click(await screen.findByRole('button', { name: GROUP }))

    const group = within(screen.getByTestId('notification-device-list'))
    expect(group.getAllByTestId('device')).toHaveLength(2)
    const list = screen.getByTestId('device-list')
    expect(within(list).getByText('Defense')).toBeTruthy()
    expect(within(list).queryByText('Twake NSE')).toBeNull()
  })

  it.each([
    ['unverified', {}],
    ['already verified', { isVerified: true }]
  ])(
    'folds a « Twake Chat notifications » device, %s, with no Verify button',
    async (_label, rest) => {
      setup([
        THIS_BROWSER,
        LAPTOP,
        device('UJNYFNGSGK', 'Twake Chat notifications', rest)
      ])

      const list = await screen.findByTestId('device-list')
      expect(await within(list).findByText('Chrome on Mac')).toBeTruthy()
      expect(within(list).queryByText('Twake Chat notifications')).toBeNull()
      expect(within(list).getAllByTestId('device')).toHaveLength(2)

      fireEvent.click(await screen.findByRole('button', { name: GROUP }))
      const row = within(
        screen.getByTestId('notification-device-list')
      ).getByTestId('device')
      expect(within(row).getByText('Twake Chat notifications')).toBeTruthy()
      expect(within(row).queryByTestId('device-verify')).toBeNull()
    }
  )

  it('shows no group when no device is a notification service', async () => {
    setup([THIS_BROWSER, LAPTOP])

    expect(await screen.findByTestId('device-list')).toBeTruthy()
    expect(screen.queryByRole('button', { name: GROUP })).toBeNull()
    expect(screen.queryByTestId('notification-device-list')).toBeNull()
  })

  it('still verifies the other devices: their Verify button asks for their own id', async () => {
    const encryption = setup([THIS_BROWSER, LAPTOP, NSE])

    const list = await screen.findByTestId('device-list')
    fireEvent.click(await within(list).findByTestId('device-verify'))

    expect(encryption.verificationRequests).toEqual(['LAPTOP'])
  })
})
