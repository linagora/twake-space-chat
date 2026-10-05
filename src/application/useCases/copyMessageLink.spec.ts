import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'

import { buildMessageLink, makeCopyMessageLink } from './copyMessageLink'

describe('buildMessageLink', () => {
  it('builds a matrix.to link with the room and the message escaped', () => {
    expect(buildMessageLink('!a:twake.app', '$b/c')).toBe(
      'https://matrix.to/#/!a%3Atwake.app/%24b%2Fc'
    )
  })
})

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
      link: buildMessageLink('!a:t', '$m')
    })
    expect(analytics.events[0]).toMatchObject({
      name: 'message_link_copy_failed'
    })
  })
})
