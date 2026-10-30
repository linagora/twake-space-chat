/** @jest-environment jsdom */
import { BroadcastChannel as NodeChannel } from 'node:worker_threads'

import { act, renderHook, waitFor } from '@testing-library/react'

import { setDraftAccount, stopDraftSync } from './drafts'
import { useMessageActions } from './useMessageActions'

jest.mock('@tanstack/react-query', () => ({
  ...jest.requireActual<object>('@tanstack/react-query'),
  useQuery: () => ({ data: undefined }),
  useQueryClient: () => ({})
}))
jest.mock('react-router', () => ({ useNavigate: () => jest.fn() }))
jest.mock('./chatAppContext', () => ({
  useChatApp: () => ({ app: {}, accountKey: '@alice:example.org' })
}))
jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key, lang: 'en' })
}))
jest.mock('./useMyBot', () => ({
  assistantRoomKey: () => ['assistant'],
  useMyBot: () => null,
  useIsMyAssistant: () => ({ isRoom: () => false })
}))
jest.mock('@/app/embedSignIn', () => ({ isEmbedded: () => false }))

describe('the composer of a conversation (#930, Dxxx)', () => {
  let other: NodeChannel
  beforeAll(() => {
    // jsdom has none: the one of Node, as the tabs of a browser
    Object.assign(globalThis, { BroadcastChannel: NodeChannel })
    setDraftAccount('@alice:example.org')
    other = new NodeChannel('twake-chat.drafts')
  })
  afterAll(() => {
    other.close()
    stopDraftSync()
  })

  it('shows the draft another tab wrote', async () => {
    const { result } = renderHook(() =>
      useMessageActions('!r:t', jest.fn(), jest.fn(), true, '!r:t')
    )
    const { key } = result.current.composer
    act(() => {
      other.postMessage({
        item: 'twake-chat.draft:@alice:example.org|!r:t',
        value: 'Typed there'
      })
    })
    await waitFor(() => {
      expect(result.current.composer.initialText).toBe('Typed there')
    })
    // A new key: the composer takes the new text
    expect(result.current.composer.key).not.toBe(key)
  })
})
