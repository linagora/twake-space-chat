/** @jest-environment jsdom */
import { act, fireEvent, screen } from '@testing-library/react'

import { aRoom } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { renderInChatApp } from '@/test/renderInChatApp'
import { withToasts } from '@/test/withToasts'

import { InfoPanel } from './InfoPanel'

// The toasts of the info of a room (D172, D374, D636): « Link copied » goes
// after the one duration of a toast without action; a refused copy is an
// error, which stays until closed and can be closed

const ROOM = '!info:localhost'

jest.mock('react-router', () => ({
  useNavigate: () => () => undefined,
  useSearchParams: () => [new URLSearchParams(), () => undefined],
  useLocation: () => ({ pathname: '/', search: '', state: null })
}))
jest.mock('./useI18n', () => ({
  useI18n: () => ({
    t: (key: string, params?: object) =>
      params ? `${key} ${JSON.stringify(params)}` : key,
    lang: 'en'
  })
}))

const writeText = jest.fn()

// The time goes by, then what it closed leaves the screen
async function wait(ms: number): Promise<void> {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(ms)
  })
  await act(async () => {
    await jest.advanceTimersByTimeAsync(0)
  })
}

async function shareLink(): Promise<void> {
  Object.assign(navigator, { clipboard: { writeText } })
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined
  })) as never
  const repository = new InMemoryChatRepository({
    rooms: [aRoom({ id: ROOM, name: 'General' })],
    infos: [
      {
        roomId: ROOM,
        name: 'General',
        avatarUrl: null,
        memberCount: 3,
        description: null,
        shareAlias: null,
        notificationLevel: 'all'
      }
    ],
    messages: { [ROOM]: [] }
  })
  renderInChatApp(
    withToasts(<InfoPanel roomId={ROOM} onClose={() => undefined} />),
    repository
  )
  fireEvent.click(await screen.findByTestId('info-more'))
  const item = await screen.findByTestId('share-room-link')
  // The time of the toast is counted from here
  jest.useFakeTimers()
  fireEvent.click(item)
  await wait(300)
}

describe('the toasts of the info of a room', () => {
  beforeAll(() => {
    globalThis.ResizeObserver = class {
      observe = (): void => undefined
      unobserve = (): void => undefined
      disconnect = (): void => undefined
    }
  })
  afterEach(() => {
    jest.useRealTimers()
    writeText.mockReset()
  })

  it('a copied link says so, and goes after the one duration of a toast without action', async () => {
    writeText.mockResolvedValue(undefined)
    await shareLink()
    expect(screen.queryByText('info.linkCopied')).not.toBe(null)
    await wait(3200)
    expect(screen.queryByText('info.linkCopied')).not.toBe(null)
    await wait(1000)
    expect(screen.queryByText('info.linkCopied')).toBe(null)
  })

  it('a copy the browser refused says so, until closed by its Close button', async () => {
    writeText.mockRejectedValue(new Error('denied'))
    await shareLink()
    expect(screen.queryByText('info.linkRefused')).not.toBe(null)
    await wait(60_000)
    expect(screen.queryByText('info.linkRefused')).not.toBe(null)
    fireEvent.click(screen.getByRole('button', { name: 'common.close' }))
    await wait(300)
    expect(screen.queryByText('info.linkRefused')).toBe(null)
  })
})
