import { makeFetchVisitorReactions } from './visitorReactions'

describe('makeFetchVisitorReactions', () => {
  it('asks ToM for the counts of the visitors', async () => {
    const fetchVisitorReactions = makeFetchVisitorReactions({
      visitorReactions: {
        fetch: (roomId, eventIds) =>
          Promise.resolve({ [eventIds[0] ?? '']: { '🎉': roomId.length } })
      }
    })

    await expect(fetchVisitorReactions('!r:hs', ['$a'])).resolves.toEqual({
      $a: { '🎉': 5 }
    })
  })

  it('answers none without ToM', async () => {
    await expect(
      makeFetchVisitorReactions({})('!r:hs', ['$a'])
    ).resolves.toEqual({})
  })
})
