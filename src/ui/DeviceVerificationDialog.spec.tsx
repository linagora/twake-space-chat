/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, screen, waitFor } from '@testing-library/react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp, type ChatApp } from '@/app/createChatApp'
import { I18nProvider } from '@/app/i18n'
import { type Verification as VerificationPort } from '@/application/ports/Verification'
import { type DeviceVerification } from '@/domain/encryption'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'
import { renderWithTheme } from '@/test/renderWithTheme'

import { DeviceVerificationDialog } from './DeviceVerificationDialog'
import { ChatAppProvider } from './chatAppContext'
import { chatKeys } from './queries'

// The decoder of the camera frames: whatever the camera sees, it reads the
// code of the other device (only the test that scans gets that far)
jest.mock('jsqr', () => ({
  __esModule: true,
  default: () => ({ binaryData: [7, 8, 9] })
}))

const BOB = '@bob:localhost'

/** The verification the client reports, of a device of the user unless a peer. */
function state(
  phase: DeviceVerification['phase'],
  more: Partial<DeviceVerification> = {}
): DeviceVerification {
  return { phase, emojis: [], qrCode: null, ...more }
}

// The Matrix client lives in a shared worker (D19): a reload mounts the
// dialog again on the same client, which kept its verification
function setup(
  initial: DeviceVerification | null = state('done', { peer: BOB })
): {
  verification: InMemoryEncryption
  analytics: InMemoryAnalytics
  fetches: jest.SpyInstance
  /** Mounts the dialog, on its own query cache unless one is given. */
  mount: (queryClient?: QueryClient) => () => void
  /** The client tells the dialog its verification changed. */
  notify: () => Promise<void>
} {
  const verification = new InMemoryEncryption({ validKey: 'k' })
  verification.verification = initial
  const fetches = jest.spyOn(verification, 'fetchVerification')
  const listeners: (() => void)[] = []
  // Through the port, whose subscribe takes the listener
  const port: VerificationPort = verification
  jest.spyOn(port, 'subscribeVerification').mockImplementation(listener => {
    listeners.push(listener)
    return () => {
      listeners.splice(listeners.indexOf(listener), 1)
    }
  })
  const analytics = new InMemoryAnalytics()
  const app: ChatApp = createChatApp({
    ...chatPorts(new InMemoryChatRepository({})),
    roomManagement: new InMemoryRoomManagement(),
    encryption: new InMemoryEncryption({ validKey: 'k' }),
    verification,
    analytics
  })
  const mount = (queryClient = new QueryClient()): (() => void) =>
    renderWithTheme(
      <I18nProvider lang="en">
        <QueryClientProvider client={queryClient}>
          <ChatAppProvider
            value={{ app, accountKey: '@a:localhost', userId: '@a:localhost' }}
          >
            <DeviceVerificationDialog />
          </ChatAppProvider>
        </QueryClientProvider>
      </I18nProvider>
    ).unmount
  const notify = async (): Promise<void> => {
    const before = fetches.mock.calls.length
    act(() => {
      listeners.forEach(listener => {
        listener()
      })
    })
    await waitFor(() => {
      expect(fetches.mock.calls.length).toBeGreaterThan(before)
    })
    await act(async () => {
      await fetches.mock.results.at(-1)?.value
    })
  }
  return { verification, analytics, fetches, mount, notify }
}

/** Mounted again, once the dialog read the verification of the client. */
async function remount(
  mount: () => () => void,
  fetches: jest.SpyInstance
): Promise<void> {
  const before = fetches.mock.calls.length
  mount()
  await waitFor(() => {
    expect(fetches.mock.calls.length).toBeGreaterThan(before)
  })
  // The answer of the fetch reaches the screen
  await act(async () => {
    await fetches.mock.results.at(-1)?.value
  })
}

function eventNames(analytics: InMemoryAnalytics): string[] {
  return analytics.events.map(event => event.name)
}

async function closedDialog(): Promise<void> {
  await waitFor(() => {
    expect(screen.queryByRole('dialog')).toBeNull()
  })
}

/** The camera API of the browser; jsdom has none. */
function giveCamera(getUserMedia: () => Promise<unknown>): void {
  Object.defineProperty(navigator, 'mediaDevices', {
    value: { getUserMedia },
    configurable: true
  })
}

afterEach(() => {
  Reflect.deleteProperty(navigator, 'mediaDevices')
})

describe('DeviceVerificationDialog, a finished verification', () => {
  it('shows that the person is verified', async () => {
    const { mount } = setup()

    mount()

    expect(await screen.findByText('Person verified')).not.toBeNull()
    expect(
      screen.getByText(
        'You trust @bob:localhost: you will know if their identity changes.'
      )
    ).not.toBeNull()
  })

  it('stays closed after a reload once the user closed it', async () => {
    const { mount, fetches } = setup()
    const unmount = mount()
    await screen.findByText('Person verified')

    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    await waitFor(() => {
      expect(screen.queryByTestId('verification-dialog')).toBeNull()
    })
    unmount()
    await remount(mount, fetches)

    expect(screen.queryByText('Person verified')).toBeNull()
    expect(screen.queryByTestId('verification-dialog')).toBeNull()
  })

  it('still shows after a reload while the user has not closed it', async () => {
    const { mount, fetches } = setup()
    const unmount = mount()
    await screen.findByText('Person verified')

    unmount()
    await remount(mount, fetches)

    expect(await screen.findByText('Person verified')).not.toBeNull()
  })

  it('closing it cancels nothing', async () => {
    const { mount, analytics } = setup()
    mount()
    await screen.findByText('Person verified')

    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    await waitFor(() => {
      expect(screen.queryByTestId('verification-dialog')).toBeNull()
    })

    expect(analytics.events.map(event => event.name)).not.toContain(
      'verification_cancelled'
    )
  })

  it('a new request after it was closed shows again', async () => {
    const { mount, verification, notify } = setup()
    mount()
    await screen.findByText('Person verified')
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    await closedDialog()

    verification.verification = state('incoming', { peer: BOB })
    await notify()

    expect(await screen.findByText('Verify a person')).not.toBeNull()
  })
})

describe('DeviceVerificationDialog, a stopped verification', () => {
  it('closed, it stays closed after a reload and cancels nothing', async () => {
    const { mount, fetches, analytics } = setup(
      state('cancelled', { peer: BOB })
    )
    const unmount = mount()
    await screen.findByText('Verification stopped')

    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    await waitFor(() => {
      expect(screen.queryByTestId('verification-dialog')).toBeNull()
    })
    unmount()
    await remount(mount, fetches)

    expect(screen.queryByText('Verification stopped')).toBeNull()
    expect(screen.queryByTestId('verification-dialog')).toBeNull()
    expect(analytics.events.map(event => event.name)).not.toContain(
      'verification_cancelled'
    )
  })
})

describe('DeviceVerificationDialog, what each step says', () => {
  it('shows nothing while there is no verification', async () => {
    const { mount, fetches } = setup(null)

    await remount(mount, fetches)

    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it.each([
    [
      'incoming',
      'Verify a new device',
      'One of your other devices asks to be verified. Do it only if you just signed in there.'
    ],
    [
      'waiting',
      'Waiting for the other device',
      'Open Twake Chat on your other device and accept the request.'
    ],
    [
      'asking',
      'Waiting for your other devices',
      'Open Twake Chat on another device where you are signed in and accept the request. None at hand? Close this window and use your recovery key.'
    ],
    [
      'comparing',
      'Compare the emojis',
      'Check that your other device shows the same emojis, in the same order.'
    ],
    ['showing_qr', 'Scan this code', 'Scan this code with your other device.'],
    [
      'choosing',
      'Waiting for the other device',
      'Your other device shows a code, or compare the emojis instead.'
    ],
    [
      'qr_scanned',
      'Did it work?',
      'Does your other device show a green check?'
    ],
    [
      'scanned',
      'Code scanned',
      'Confirm on your other device that it shows a success.'
    ],
    [
      'done',
      'Device verified',
      'Your devices trust each other: the encrypted history is shared with this device.'
    ],
    [
      'cancelled',
      'Verification stopped',
      'Nothing was trusted. You can start again from the security banner.'
    ]
  ] as const)(
    'with another device of the user, %s: « %s »',
    async (phase, title, text) => {
      const { mount } = setup(state(phase))

      mount()

      expect(await screen.findByRole('heading', { name: title })).not.toBeNull()
      expect(screen.getByText(text)).not.toBeNull()
    }
  )

  it.each([
    [
      'incoming',
      'Verify a person',
      '@bob:localhost asks you to verify each other. Accept only if you know it is them.'
    ],
    ['waiting', 'Waiting for them', 'Waiting for them to accept the request.'],
    ['asking', 'Waiting for them', 'Waiting for them to accept the request.'],
    [
      'comparing',
      'Compare the emojis',
      'Check that @bob:localhost sees the same emojis, in the same order, for example by phone.'
    ],
    [
      'showing_qr',
      'Waiting for them',
      'Waiting for them to accept the request.'
    ],
    ['choosing', 'Waiting for them', 'Waiting for them to accept the request.'],
    [
      'qr_scanned',
      'Waiting for them',
      'Waiting for them to accept the request.'
    ],
    ['scanned', 'Waiting for them', 'Waiting for them to accept the request.'],
    [
      'done',
      'Person verified',
      'You trust @bob:localhost: you will know if their identity changes.'
    ],
    [
      'cancelled',
      'Verification stopped',
      'Nothing was trusted. You can start again from their profile.'
    ]
  ] as const)('with a person, %s: « %s »', async (phase, title, text) => {
    const { mount } = setup(state(phase, { peer: BOB }))

    mount()

    expect(await screen.findByRole('heading', { name: title })).not.toBeNull()
    expect(screen.getByText(text)).not.toBeNull()
  })

  it.each(['waiting', 'asking', 'choosing', 'scanned'] as const)(
    'while it waits for the other side (%s), it shows that it loads',
    async phase => {
      const { mount } = setup(state(phase))

      mount()

      expect(
        await screen.findByRole('progressbar', { name: 'Loading…' })
      ).not.toBeNull()
    }
  )

  it.each([
    'incoming',
    'comparing',
    'showing_qr',
    'qr_scanned',
    'done'
  ] as const)(
    'while the user has something to do (%s), it shows no loader',
    async phase => {
      const { mount } = setup(state(phase))

      mount()

      await screen.findByRole('dialog')
      expect(screen.queryByRole('progressbar')).toBeNull()
    }
  )

  it.each(['waiting', 'asking', 'scanned', 'done', 'cancelled'] as const)(
    'with nothing to answer (%s), its one button is Close',
    async phase => {
      const { mount } = setup(state(phase))

      mount()

      await screen.findByRole('dialog')
      expect(
        screen.getAllByRole('button').map(button => button.textContent)
      ).toEqual([''])
      expect(screen.getByRole('button', { name: 'Close' })).not.toBeNull()
    }
  )
})

describe('DeviceVerificationDialog, a request from another device', () => {
  it('« Verify » accepts it', async () => {
    const { mount, verification, analytics } = setup(state('incoming'))
    mount()

    fireEvent.click(await screen.findByRole('button', { name: 'Verify' }))

    await waitFor(() => {
      expect(verification.verification?.phase).toBe('waiting')
    })
    expect(analytics.events).toContainEqual({
      name: 'verification_accepted',
      input: 'pointer'
    })
  })

  it('« Not now » declines it and closes the dialog', async () => {
    const { mount, verification, analytics } = setup(state('incoming'))
    mount()

    fireEvent.click(await screen.findByRole('button', { name: 'Not now' }))

    await closedDialog()
    expect(verification.verification).toBeNull()
    expect(analytics.events).toContainEqual({
      name: 'verification_cancelled',
      input: 'pointer'
    })
  })
})

describe('DeviceVerificationDialog, comparing the emojis', () => {
  const emojis = [
    { symbol: '🐶', name: 'Dog' },
    { symbol: '🔑', name: 'Key' },
    { symbol: '🎸', name: 'Guitar' }
  ]

  it('shows the emojis with their names, in order', async () => {
    const { mount } = setup(state('comparing', { emojis }))

    mount()

    const items = await screen.findAllByRole('listitem')
    expect(items.map(item => item.textContent)).toEqual([
      '🐶Dog',
      '🔑Key',
      '🎸Guitar'
    ])
  })

  it('« They match » confirms them', async () => {
    const { mount, verification, analytics } = setup(
      state('comparing', { emojis })
    )
    mount()

    fireEvent.click(await screen.findByRole('button', { name: 'They match' }))

    await waitFor(() => {
      expect(verification.comparisons).toEqual([true])
    })
    expect(analytics.events).toContainEqual({
      name: 'verification_compared',
      input: 'pointer',
      isSame: true
    })
  })

  it('« They differ » refuses them', async () => {
    const { mount, verification, analytics } = setup(
      state('comparing', { emojis })
    )
    mount()

    fireEvent.click(await screen.findByRole('button', { name: 'They differ' }))

    await waitFor(() => {
      expect(verification.comparisons).toEqual([false])
    })
    expect(analytics.events).toContainEqual({
      name: 'verification_compared',
      input: 'pointer',
      isSame: false
    })
  })
})

describe('DeviceVerificationDialog, comparing the numbers', () => {
  // The other device only does the decimal SAS (the Flutter client)
  const decimals = [8895, 8711, 4845] as const

  it('shows the three numbers, never the waiting spinner', async () => {
    const { mount } = setup(state('comparing', { decimals }))

    mount()

    expect(
      (await screen.findByTestId('verification-decimals')).textContent
    ).toBe('8895-8711-4845')
    expect(screen.queryByRole('progressbar')).toBeNull()
    expect(screen.queryByRole('listitem')).toBeNull()
  })

  it('asks to compare the numbers, not the emojis', async () => {
    const { mount } = setup(state('comparing', { decimals }))

    mount()

    expect(
      await screen.findByRole('heading', { name: 'Compare the numbers' })
    ).not.toBeNull()
    expect(
      screen.getByText(
        'Check that your other device shows the same numbers, in the same order.'
      )
    ).not.toBeNull()
  })

  it('with a person, says who to compare with', async () => {
    const { mount } = setup(state('comparing', { decimals, peer: BOB }))

    mount()

    expect(
      await screen.findByRole('heading', { name: 'Compare the numbers' })
    ).not.toBeNull()
    expect(
      screen.getByText(
        'Check that @bob:localhost sees the same numbers, in the same order, for example by phone.'
      )
    ).not.toBeNull()
  })

  it('« They match » confirms them', async () => {
    const { mount, verification } = setup(state('comparing', { decimals }))
    mount()

    fireEvent.click(await screen.findByRole('button', { name: 'They match' }))

    await waitFor(() => {
      expect(verification.comparisons).toEqual([true])
    })
  })

  it('« They differ » refuses them', async () => {
    const { mount, verification } = setup(state('comparing', { decimals }))
    mount()

    fireEvent.click(await screen.findByRole('button', { name: 'They differ' }))

    await waitFor(() => {
      expect(verification.comparisons).toEqual([false])
    })
  })

  it('shows the emojis, not numbers, when there are emojis', async () => {
    const { mount } = setup(
      state('comparing', { emojis: [{ symbol: '🐶', name: 'Dog' }] })
    )

    mount()

    await screen.findByRole('heading', { name: 'Compare the emojis' })
    expect(screen.queryByTestId('verification-decimals')).toBeNull()
  })
})

describe('DeviceVerificationDialog, the QR code', () => {
  const qrCode = new Uint8Array([1, 2, 3, 4])

  it('shows the code for the other device to scan', async () => {
    const { mount } = setup(state('showing_qr', { qrCode }))

    mount()

    expect(
      await screen.findByRole('img', {
        name: 'QR code to scan with the other device'
      })
    ).not.toBeNull()
  })

  it('shows no code while the client has none yet', async () => {
    const { mount } = setup(state('showing_qr'))

    mount()

    await screen.findByRole('heading', { name: 'Scan this code' })
    expect(screen.queryByRole('img')).toBeNull()
  })

  it.each(['showing_qr', 'choosing'] as const)(
    '« Compare emojis instead » leaves the code (%s)',
    async phase => {
      const { mount, verification, analytics } = setup(state(phase, { qrCode }))
      mount()

      fireEvent.click(
        await screen.findByRole('button', { name: 'Compare emojis instead' })
      )

      await waitFor(() => {
        expect(verification.verification?.phase).toBe('waiting')
      })
      expect(analytics.events).toContainEqual({
        name: 'verification_emojis_chosen',
        input: 'pointer'
      })
    }
  )

  it.each(['showing_qr', 'choosing'] as const)(
    'offers no scan without a camera API (%s)',
    async phase => {
      const { mount } = setup(state(phase, { qrCode }))

      mount()

      await screen.findByRole('button', { name: 'Compare emojis instead' })
      expect(
        screen.queryByRole('button', {
          name: 'Scan the code of the other device'
        })
      ).toBeNull()
    }
  )

  it('« Yes »: the other device shows a success', async () => {
    const { mount, verification, analytics } = setup(state('qr_scanned'))
    mount()

    fireEvent.click(await screen.findByRole('button', { name: 'Yes' }))

    await waitFor(() => {
      expect(verification.verification?.phase).toBe('done')
    })
    expect(analytics.events).toContainEqual({
      name: 'verification_scan_confirmed',
      input: 'pointer',
      isOk: true
    })
  })

  it('« No »: the other device shows no success', async () => {
    const { mount, verification, analytics } = setup(state('qr_scanned'))
    mount()

    fireEvent.click(await screen.findByRole('button', { name: 'No' }))

    await waitFor(() => {
      expect(verification.verification?.phase).toBe('cancelled')
    })
    expect(analytics.events).toContainEqual({
      name: 'verification_scan_confirmed',
      input: 'pointer',
      isOk: false
    })
  })
})

describe('DeviceVerificationDialog, scanning the code of the other device', () => {
  const qrCode = new Uint8Array([1, 2, 3, 4])
  const scanButton = { name: 'Scan the code of the other device' }
  const cameraLabel = 'Camera, pointed at the code of the other device'
  const cameraError =
    'The camera is not available. Show your code or compare the emojis instead.'

  it.each(['showing_qr', 'choosing'] as const)(
    'the scan button opens the camera in place of the code (%s)',
    async phase => {
      giveCamera(() => new Promise(() => undefined))
      const { mount } = setup(state(phase, { qrCode }))
      mount()

      fireEvent.click(await screen.findByRole('button', scanButton))

      expect(await screen.findByLabelText(cameraLabel)).not.toBeNull()
      expect(screen.queryByRole('button', scanButton)).toBeNull()
      expect(screen.queryByRole('img')).toBeNull()
      expect(screen.queryByRole('progressbar')).toBeNull()
      expect(
        screen.getByRole('button', { name: 'Compare emojis instead' })
      ).not.toBeNull()
    }
  )

  it('a camera that cannot open says so and gives the code back', async () => {
    giveCamera(() => Promise.reject(new Error('NotAllowedError')))
    const { mount } = setup(state('showing_qr', { qrCode }))
    mount()

    fireEvent.click(await screen.findByRole('button', scanButton))

    expect((await screen.findByRole('alert')).textContent).toBe(cameraError)
    expect(screen.queryByLabelText(cameraLabel)).toBeNull()
    expect(
      await screen.findByRole('img', {
        name: 'QR code to scan with the other device'
      })
    ).not.toBeNull()
    expect(screen.getByRole('button', scanButton)).not.toBeNull()
  })

  it('trying the camera again clears its error', async () => {
    let attempts = 0
    giveCamera(() => {
      attempts += 1
      return attempts === 1
        ? Promise.reject(new Error('NotAllowedError'))
        : new Promise(() => undefined)
    })
    const { mount } = setup(state('showing_qr', { qrCode }))
    mount()
    fireEvent.click(await screen.findByRole('button', scanButton))
    await screen.findByRole('alert')

    fireEvent.click(screen.getByRole('button', scanButton))

    expect(await screen.findByLabelText(cameraLabel)).not.toBeNull()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('the camera error goes once the verification moves on', async () => {
    giveCamera(() => Promise.reject(new Error('NotAllowedError')))
    const { mount, verification, notify } = setup(
      state('showing_qr', { qrCode })
    )
    mount()
    fireEvent.click(await screen.findByRole('button', scanButton))
    await screen.findByRole('alert')

    verification.verification = state('qr_scanned')
    await notify()

    expect(
      await screen.findByRole('heading', { name: 'Did it work?' })
    ).not.toBeNull()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('a code the camera reads is sent, and the camera closes', async () => {
    const stop = jest.fn()
    giveCamera(() => Promise.resolve({ getTracks: () => [{ stop }] }))
    jest.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue()
    jest
      .spyOn(HTMLVideoElement.prototype, 'videoWidth', 'get')
      .mockReturnValue(2)
    jest
      .spyOn(HTMLVideoElement.prototype, 'videoHeight', 'get')
      .mockReturnValue(2)
    jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      drawImage: () => undefined,
      getImageData: () => ({
        data: new Uint8ClampedArray(16),
        width: 2,
        height: 2
      })
    } as never)
    const { mount, verification, analytics } = setup(
      state('showing_qr', { qrCode })
    )
    mount()

    fireEvent.click(await screen.findByRole('button', scanButton))

    await waitFor(
      () => {
        expect(verification.scannedCodes).toEqual([new Uint8Array([7, 8, 9])])
        // The camera reads a frame every 250 ms: room for a loaded runner
      },
      { timeout: 3000 }
    )
    expect(analytics.events).toContainEqual({
      name: 'verification_qr_scanned',
      input: 'pointer'
    })
    expect(stop).toHaveBeenCalled()
    await waitFor(
      () => {
        expect(screen.queryByLabelText(cameraLabel)).toBeNull()
      },
      { timeout: 3000 }
    )
  })
})

describe('DeviceVerificationDialog, closing a running verification', () => {
  it('the X cancels it', async () => {
    const { mount, verification, analytics } = setup(state('waiting'))
    mount()

    fireEvent.click(await screen.findByRole('button', { name: 'Close' }))

    await closedDialog()
    expect(verification.verification).toBeNull()
    expect(analytics.events).toContainEqual({
      name: 'verification_cancelled',
      input: 'pointer'
    })
  })

  it('Escape cancels it', async () => {
    const { mount, verification, analytics } = setup(state('comparing'))
    mount()

    fireEvent.keyDown(await screen.findByRole('dialog'), { key: 'Escape' })

    await closedDialog()
    expect(verification.verification).toBeNull()
    expect(eventNames(analytics)).toContain('verification_cancelled')
  })

  it('stays closed when the client then reports it stopped', async () => {
    const { mount, verification, notify } = setup(state('waiting'))
    mount()
    fireEvent.click(await screen.findByRole('button', { name: 'Close' }))
    await closedDialog()

    verification.verification = state('cancelled')
    await notify()

    expect(screen.queryByText('Verification stopped')).toBeNull()
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})

describe('DeviceVerificationDialog, a verification that moves on', () => {
  it('shows the next step the client reports', async () => {
    const { mount, verification, notify } = setup(state('waiting'))
    mount()
    await screen.findByRole('heading', { name: 'Waiting for the other device' })

    verification.verification = state('comparing', {
      emojis: [{ symbol: '🐶', name: 'Dog' }]
    })
    await notify()

    expect(
      await screen.findByRole('heading', { name: 'Compare the emojis' })
    ).not.toBeNull()
    expect(screen.getByText('Dog')).not.toBeNull()
  })
})

describe('DeviceVerificationDialog, once the verification is done', () => {
  it('shows the check mark only once it is done', async () => {
    const { mount, verification, notify } = setup(state('comparing'))
    mount()
    await screen.findByRole('heading', { name: 'Compare the emojis' })
    expect(screen.queryByTestId('verification-done')).toBeNull()

    verification.verification = state('done')
    await notify()

    expect(await screen.findByTestId('verification-done')).not.toBeNull()
  })

  it('shows no check mark on a stopped verification', async () => {
    const { mount } = setup(state('cancelled', { peer: BOB }))
    mount()

    await screen.findByText('Verification stopped')

    expect(screen.queryByTestId('verification-done')).toBeNull()
  })

  // The banner and the lock icons read the trust again, and an encrypted
  // picture may be readable now: their cached data goes stale at done only
  it('reads the trust and the pictures again once done, not before', async () => {
    const { mount, verification, notify } = setup(state('comparing'))
    const queryClient = new QueryClient()
    const security = chatKeys.security('@a:localhost')
    const picture = [...chatKeys.mediaAll('@a:localhost'), 'mxc://x/pic']
    queryClient.setQueryData(security, 'unverified')
    queryClient.setQueryData(picture, 'blob:pic')
    const isStale = (key: readonly unknown[]): boolean | undefined =>
      queryClient.getQueryState(key)?.isInvalidated
    mount(queryClient)
    await screen.findByRole('heading', { name: 'Compare the emojis' })
    expect([isStale(security), isStale(picture)]).toEqual([false, false])

    verification.verification = state('done')
    await notify()

    await waitFor(() => {
      expect([isStale(security), isStale(picture)]).toEqual([true, true])
    })
  })
})
