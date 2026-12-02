/** @jest-environment jsdom */
// Clément, 2026-12-02: « @room » stands out in orange in a pinned card too,
// as in the bubble (the card draws the message as the bubble does).
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { screen } from '@testing-library/react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { I18nProvider } from '@/app/i18n'
import { aMessage } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'
import { renderWithTheme } from '@/test/renderWithTheme'

import { PinnedView } from './PinnedView'
import { ChatAppProvider } from './chatAppContext'

jest.mock('react-router', () => ({
  useSearchParams: () => [new URLSearchParams(), jest.fn()]
}))

/** The hue of a CSS colour (#rgb, #rrggbb or rgb()), in degrees. */
function hueOf(colour: string): number {
  const hex = /^#([\da-f]{3}|[\da-f]{6})$/i.exec(colour)?.[1]
  const rgb = /^rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(colour)
  let channels: number[]
  if (hex) {
    const full =
      hex.length === 3
        ? hex
            .split('')
            .map(c => c + c)
            .join('')
        : hex
    channels = [0, 2, 4].map(i => parseInt(full.slice(i, i + 2), 16))
  } else if (rgb) {
    channels = [rgb[1], rgb[2], rgb[3]].map(Number)
  } else {
    throw new Error(`not a colour this spec reads: « ${colour} »`)
  }
  const [r, g, b] = channels.map(c => c / 255) as [number, number, number]
  const max = Math.max(r, g, b)
  const d = max - Math.min(r, g, b)
  const h =
    max === r
      ? ((g - b) / d) % 6
      : max === g
        ? (b - r) / d + 2
        : (r - g) / d + 4
  return (h * 60 + 360) % 360
}

function renderPin(text: string, mentionsRoom: boolean): void {
  const message = aMessage({
    id: '$p',
    text,
    html: null,
    ...(mentionsRoom ? { mentionsRoom: true as const } : {})
  })
  const repository = new InMemoryChatRepository({
    messages: { '!r': [message] }
  })
  repository.pinnedIds.set('!r', ['$p'])
  const app = createChatApp({
    ...chatPorts(repository),
    analytics: new InMemoryAnalytics(),
    roomManagement: new InMemoryRoomManagement(),
    encryption: new InMemoryEncryption({ validKey: 'k' }),
    verification: new InMemoryEncryption({ validKey: 'k' })
  })
  renderWithTheme(
    <I18nProvider lang="en">
      <QueryClientProvider client={new QueryClient()}>
        <ChatAppProvider
          value={{ app, accountKey: '@a:localhost', userId: '@a:localhost' }}
        >
          <PinnedView
            roomId="!r"
            onBack={() => undefined}
            onShown={() => undefined}
          />
        </ChatAppProvider>
      </QueryClientProvider>
    </I18nProvider>
  )
}

describe('A pinned card, « @room »', () => {
  it('is an orange pill, as in the bubble', async () => {
    renderPin('hey @room, look', true)
    await screen.findByTestId('pinned-view-item')

    const pill = document.querySelector('[data-mention-room]')
    expect(pill?.textContent).toBe('@room')
    const h = hueOf(getComputedStyle(pill ?? document.body).color)
    expect(h).toBeGreaterThanOrEqual(15)
    expect(h).toBeLessThanOrEqual(60)
  })

  it('is no pill when the message does not name everyone', async () => {
    renderPin('hey @room, look', false)
    await screen.findByTestId('pinned-view-item')

    expect(document.querySelector('[data-mention-room]')).toBeNull()
  })
})
