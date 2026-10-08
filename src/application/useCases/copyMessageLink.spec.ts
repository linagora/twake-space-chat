import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { eventPermalink } from '@/domain/permalink'

import { makeCopyMessageLink } from './copyMessageLink'

describe('copyMessageLink', () => {
  it('writes the link and tracks it, never the link itself', async () => {
    const analytics = new InMemoryAnalytics()
    const written: string[] = []

    const result = await makeCopyMessageLink({
      analytics,
      writeText: text => {
        written.push(text)
        return Promise.resolve()
      }
    })('!a:t', '$m', 'pointer')

    expect(result.ok).toBe(true)
    expect(written).toEqual([result.link])
    expect(analytics.events).toEqual([
      { name: 'message_link_copied', roomId: '!a:t', input: 'pointer' }
    ])
  })

  it('gives the link back when the browser refuses the clipboard', async () => {
    const analytics = new InMemoryAnalytics()

    const result = await makeCopyMessageLink({
      analytics,
      writeText: () => Promise.reject(new Error('denied'))
    })('!a:t', '$m', 'pointer')

    expect(result).toEqual({
      ok: false,
      error: 'clipboard_refused',
      link: eventPermalink('!a:t', '$m')
    })
    expect(analytics.events[0]).toMatchObject({
      name: 'message_link_copy_failed'
    })
  })
})
