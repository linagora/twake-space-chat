import { QueryClient, QueryObserver } from '@tanstack/react-query'

import { MEDIA_GC_MS, chatKeys } from './queries'
import { revokeMediaUrls } from './revokeMediaUrls'

describe('revokeMediaUrls', () => {
  let revoke: jest.SpyInstance
  beforeEach(() => {
    jest.useFakeTimers()
    Object.assign(URL, { revokeObjectURL: () => undefined })
    revoke = jest
      .spyOn(URL, 'revokeObjectURL')
      .mockImplementation(() => undefined)
  })
  afterEach(() => {
    jest.useRealTimers()
    revoke.mockRestore()
  })

  function setUp(isHeld?: (url: string) => boolean): QueryClient {
    const queryClient = new QueryClient()
    revokeMediaUrls(queryClient.getQueryCache(), isHeld)
    return queryClient
  }

  it('revokes the URL of a media once unused for MEDIA_GC_MS, not while a screen uses it', async () => {
    const queryClient = setUp()
    const observer = new QueryObserver(queryClient, {
      queryKey: chatKeys.mediaAttachment('a', '!r:x', '$e'),
      queryFn: () => Promise.resolve('blob:video'),
      gcTime: MEDIA_GC_MS,
      staleTime: Infinity
    })
    const unsubscribe = observer.subscribe(() => undefined)
    await jest.advanceTimersByTimeAsync(MEDIA_GC_MS * 2)
    expect(revoke).not.toHaveBeenCalled()

    unsubscribe()
    await jest.advanceTimersByTimeAsync(MEDIA_GC_MS - 1)
    expect(revoke).not.toHaveBeenCalled()
    await jest.advanceTimersByTimeAsync(1)
    expect(revoke).toHaveBeenCalledWith('blob:video')
  })

  it('leaves other queries, other values and the held URL alone, and strips a fragment', () => {
    const queryClient = setUp(url => url === 'blob:mini')
    const cache = queryClient.getQueryCache()
    queryClient.setQueryData(['rooms', 'a'], 'blob:not-media')
    queryClient.setQueryData(
      chatKeys.mediaUrl('a', 'mxc://x/y', 32, 'crop'),
      null
    )
    queryClient.setQueryData(
      chatKeys.mediaAttachment('a', '!r', '$mini'),
      'blob:mini'
    )
    queryClient.setQueryData(
      chatKeys.mediaPdf('a', '!r', '$pdf'),
      'blob:pdf#toolbar=0'
    )
    for (const query of cache.getAll()) cache.remove(query)
    expect(revoke).toHaveBeenCalledTimes(1)
    expect(revoke).toHaveBeenCalledWith('blob:pdf')
  })
})
