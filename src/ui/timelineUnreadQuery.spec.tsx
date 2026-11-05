/** @jest-environment jsdom */
import {
  QueryClient,
  QueryClientProvider,
  useQuery
} from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import { type ReactElement, type ReactNode } from 'react'

import { timelineUnreadQuery } from './queries'

describe('the count a room opens with', () => {
  it('is read again on coming back: the one of the last visit says nothing', async () => {
    let main = 0
    const app = {
      rooms: {
        fetchTimelineUnread: () => Promise.resolve({ main, threadId: null })
      }
    }
    const client = new QueryClient()
    const wrapper = ({ children }: { children: ReactNode }): ReactElement => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    )
    const query = timelineUnreadQuery(app, 'a', '!room')

    const visit = renderHook(() => useQuery(query), { wrapper })
    await waitFor(() => {
      expect(visit.result.current.data).toEqual({ main: 0, threadId: null })
    })
    visit.unmount()
    await act(() => new Promise(resolve => setTimeout(resolve)))
    main = 20

    const back = renderHook(() => useQuery(query), { wrapper })

    expect(back.result.current.data).toBeUndefined()
    await waitFor(() => {
      expect(back.result.current.data).toEqual({ main: 20, threadId: null })
    })
  })
})
