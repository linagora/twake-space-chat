/** @jest-environment jsdom */
import {
  QueryClient,
  QueryClientProvider,
  useQuery
} from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import { type ReactElement, type ReactNode } from 'react'

import { type ChatApp } from '@/app/createChatApp'

import { timelineUnreadQuery } from './queries'

describe('the count a room opens with', () => {
  it('is read again on coming back: the one of the last visit says nothing', async () => {
    let main = 0
    const app = {
      rooms: { fetchTimelineUnread: () => Promise.resolve({ main }) }
    } as unknown as ChatApp
    const client = new QueryClient()
    const wrapper = ({ children }: { children: ReactNode }): ReactElement => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    )
    const open = () =>
      renderHook(() => useQuery(timelineUnreadQuery(app, 'a', '!room')), {
        wrapper
      })

    const visit = open()
    await waitFor(() => {
      expect(visit.result.current.data).toEqual({ main: 0 })
    })
    visit.unmount()
    await act(() => new Promise(resolve => setTimeout(resolve)))
    main = 20

    const back = open()

    expect(back.result.current.data).toBeUndefined()
    await waitFor(() => {
      expect(back.result.current.data).toEqual({ main: 20 })
    })
  })
})
