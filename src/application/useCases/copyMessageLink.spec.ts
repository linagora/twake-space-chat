import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'

import { makeCopyMessageLink } from './copyMessageLink'

const ORIGIN = 'https://chat.twake.app'

describe('copyMessageLink', () => {
  it('writes the link to the message in Twake Chat and tracks it, never the link itself', async () => {
    const analytics = new InMemoryAnalytics()
    const written: string[] = []

    const result = await makeCopyMessageLink({
      analytics,
      writeText: text => {
        written.push(text)
        return Promise.resolve()
      },
      origin: () => ORIGIN
    })('!a:t', '$m/1', 'pointer')

    expect(result.link).toBe(
      'https://chat.twake.app/rooms/!a%3At?event=%24m%2F1'
    )
    expect(written).toEqual([result.link])
    expect(analytics.events).toEqual([
      { name: 'message_link_copied', roomId: '!a:t', input: 'pointer' }
    ])
  })

  it('gives the link back when the browser refuses the clipboard', async () => {
    const analytics = new InMemoryAnalytics()

    const result = await makeCopyMessageLink({
      analytics,
      writeText: () => Promise.reject(new Error('denied')),
      origin: () => ORIGIN
    })('!a:t', '$m', 'pointer')

    expect(result).toEqual({
      ok: false,
      error: 'clipboard_refused',
      link: 'https://chat.twake.app/rooms/!a%3At?event=%24m'
    })
    expect(analytics.events[0]).toMatchObject({
      name: 'message_link_copy_failed'
    })
  })
})
