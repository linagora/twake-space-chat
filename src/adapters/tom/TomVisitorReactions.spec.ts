import { readCounts, TomVisitorReactions } from './TomVisitorReactions'

describe('TomVisitorReactions', () => {
  afterEach(() => {
    jest.restoreAllMocks()
  })

  it('asks ToM for the messages of a room, without a token', async () => {
    const fetchMock = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(
        new Response(JSON.stringify({ reactions: { $a: { '👍': 2 } } }))
      )
    const reactions = new TomVisitorReactions('https://tom.test')

    await expect(reactions.fetch('!r:hs', ['$a', '$b'])).resolves.toEqual({
      $a: { '👍': 2 }
    })
    expect(fetchMock).toHaveBeenCalledWith(
      'https://tom.test/_twake/v1/public-pages/reactions?room_id=%21r%3Ahs&event_id=%24a&event_id=%24b'
    )
  })

  it('answers nothing when ToM refuses the room', async () => {
    jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response('', { status: 404 }))

    await expect(
      new TomVisitorReactions('https://tom.test').fetch('!r:hs', ['$a'])
    ).resolves.toEqual({})
  })

  it('keeps positive whole counts only', () => {
    expect(
      readCounts({ $a: { '👍': 2, '❤️': 0, '🎉': 'x', '😂': 1.5 }, $b: 3 })
    ).toEqual({ $a: { '👍': 2 }, $b: {} })
  })
})
