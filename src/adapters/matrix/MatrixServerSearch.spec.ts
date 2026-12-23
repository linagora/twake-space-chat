import { createClient, Room } from 'matrix-js-sdk'

import { MatrixServerSearch } from './MatrixServerSearch'

const ME = '@me:twake.app'

const found = (roomId: string, eventId: string, sentAt: number): object => ({
  result: {
    event_id: eventId,
    room_id: roomId,
    sender: '@bob:twake.app',
    type: 'm.room.message',
    origin_server_ts: sentAt,
    content: { msgtype: 'm.text', body: `owner ${eventId}` }
  }
})

const setup = (
  answer: object
): {
  search: MatrixServerSearch
  requests: { url: URL; body: unknown }[]
} => {
  const requests: { url: URL; body: unknown }[] = []
  const client = createClient({
    baseUrl: 'https://matrix.twake.app',
    userId: ME,
    accessToken: 'token',
    fetchFn: (input, init) => {
      requests.push({
        url: new URL(input instanceof Request ? input.url : String(input)),
        body:
          typeof init?.body === 'string'
            ? (JSON.parse(init.body) as unknown)
            : null
      })
      return Promise.resolve(
        new Response(
          JSON.stringify({ search_categories: { room_events: answer } }),
          { headers: { 'content-type': 'application/json' } }
        )
      )
    }
  })
  jest
    .spyOn(client, 'getRoom')
    .mockImplementation(roomId => new Room(String(roomId), client, ME))
  return { search: new MatrixServerSearch(client), requests }
}

describe('MatrixServerSearch', () => {
  it('asks once for 50 matches of all the rooms, newest first', async () => {
    const { search, requests } = setup({ results: [] })

    await search.fetchMatches({ query: 'owner', roomIds: ['!a', '!b'] })

    expect(requests).toHaveLength(1)
    expect(requests[0]?.url.searchParams.get('next_batch')).toBeNull()
    expect(requests[0]?.body).toMatchObject({
      search_categories: {
        room_events: {
          search_term: 'owner',
          order_by: 'recent',
          filter: { rooms: ['!a', '!b'], limit: 50 }
        }
      }
    })
  })

  it('gives each match with its own room, and the token of the next page', async () => {
    const { search } = setup({
      results: [found('!b', '$2', 2), found('!a', '$1', 1)],
      next_batch: 'page2'
    })

    const page = await search.fetchMatches({
      query: 'owner',
      roomIds: ['!a', '!b']
    })

    expect(page.next).toBe('page2')
    expect(
      page.messages.map(message => [message.roomId, message.messageId])
    ).toEqual([
      ['!b', '$2'],
      ['!a', '$1']
    ])
  })

  it('asks for the page after a token, and says when there is no other', async () => {
    const { search, requests } = setup({ results: [found('!a', '$1', 1)] })

    const page = await search.fetchMatches({
      query: 'owner',
      roomIds: ['!a'],
      after: 'page2'
    })

    expect(requests[0]?.url.searchParams.get('next_batch')).toBe('page2')
    expect(page.next).toBeNull()
  })
})
