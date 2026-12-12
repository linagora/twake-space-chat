/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within
} from '@testing-library/react'

import {
  overlayThemeOptions,
  SpaceOverlayProvider,
  TwakeMuiThemeProvider
} from '@linagora/twake-mui'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { ACCESSIBLE_THEME, withThemeOptions } from '@/app/theme'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'
import { stubMediaBrowser } from '@/test/renderInChatApp'

import { AvatarPreview } from './AvatarPreview'
import { ChatAppProvider } from './chatAppContext'

jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key })
}))

const AVATAR = 'mxc://matrix.test/overlay-avatar'

it.each([
  ['cannot be fetched', 'unavailable-avatar'],
  ['cannot be decoded', 'undecodable-avatar']
])('retries on reopen when the fallback %s', async (failure, mediaId) => {
  stubMediaBrowser()
  Object.defineProperty(navigator, 'serviceWorker', {
    configurable: true,
    value: {
      controller: { postMessage: jest.fn() },
      register: jest.fn().mockResolvedValue({}),
      addEventListener: jest.fn(),
      removeEventListener: jest.fn()
    }
  })
  const frame = document.createElement('iframe')
  document.body.append(frame)
  const overlay = {
    getStatus: () => 'connected' as const,
    getBody: () => frame.contentDocument?.body ?? null,
    subscribe: () => () => undefined
  }
  const avatar = `${AVATAR}-${mediaId}`
  const userId = '@alice:matrix.test'
  const repository = new InMemoryChatRepository({ rooms: [], messages: {} })
  jest.spyOn(repository, 'fetchMediaAuth').mockResolvedValue({
    homeserverUrl: 'https://matrix.test',
    accessToken: 'test-token',
    userId
  })
  const fetchMedia = jest.spyOn(repository, 'fetchMedia')
  if (failure === 'cannot be decoded') {
    repository.media.set(avatar, {
      data: new Uint8Array([0]),
      mimeType: 'image/png'
    })
  }
  const encryption = new InMemoryEncryption({ validKey: 'key' })
  const app = createChatApp({
    ...chatPorts(repository),
    roomManagement: new InMemoryRoomManagement(userId),
    encryption,
    verification: encryption,
    analytics: new InMemoryAnalytics()
  })
  const { unmount } = render(
    <TwakeMuiThemeProvider
      themeOptions={withThemeOptions(
        ACCESSIBLE_THEME,
        overlayThemeOptions(overlay)
      )}
    >
      <SpaceOverlayProvider overlay={overlay}>
        <QueryClientProvider client={new QueryClient()}>
          <ChatAppProvider value={{ app, accountKey: userId, userId }}>
            <AvatarPreview avatarUrl={avatar} name="Alice">
              Alice
            </AvatarPreview>
          </ChatAppProvider>
        </QueryClientProvider>
      </SpaceOverlayProvider>
    </TwakeMuiThemeProvider>
  )

  try {
    fireEvent.click(screen.getByRole('button', { name: 'info.photoLarge' }))
    const body = overlay.getBody()
    if (!body) throw new Error('The overlay frame has no document body')
    const overlayScreen = within(body)
    const viewer = within(await overlayScreen.findByRole('dialog'))
    const image = await viewer.findByRole('img', { name: 'Alice' })
    expect(image.ownerDocument).toBe(frame.contentDocument)
    expect(image.getAttribute('src')).toContain('/_matrix/client/v1/media/')

    fireEvent.error(image)

    if (failure === 'cannot be decoded') {
      await waitFor(() => {
        expect(
          viewer.getByRole('img', { name: 'Alice' }).getAttribute('src')
        ).toBe('blob:image/png')
      })
      fireEvent.error(viewer.getByRole('img', { name: 'Alice' }))
    }
    expect((await viewer.findByRole('alert')).textContent).toBe(
      'errors.unknown'
    )
    expect(fetchMedia).toHaveBeenCalledTimes(1)
    fireEvent.click(viewer.getByRole('button', { name: 'common.close' }))

    repository.media.set(avatar, {
      data: new Uint8Array([1]),
      mimeType: 'image/jpeg'
    })
    fireEvent.click(screen.getByRole('button', { name: 'info.photoLarge' }))
    const reopened = within(await overlayScreen.findByRole('dialog'))
    const recovered = await reopened.findByRole('img', { name: 'Alice' })
    expect(recovered.getAttribute('src')).toBe('blob:image/jpeg')
    expect(fetchMedia).toHaveBeenCalledTimes(2)
    fireEvent.click(reopened.getByRole('button', { name: 'common.close' }))

    fireEvent.click(screen.getByRole('button', { name: 'info.photoLarge' }))
    const cached = within(await overlayScreen.findByRole('dialog'))
    expect(
      (await cached.findByRole('img', { name: 'Alice' })).getAttribute('src')
    ).toBe('blob:image/jpeg')
    expect(fetchMedia).toHaveBeenCalledTimes(2)
  } finally {
    unmount()
    frame.remove()
    Reflect.deleteProperty(navigator, 'serviceWorker')
  }
})
