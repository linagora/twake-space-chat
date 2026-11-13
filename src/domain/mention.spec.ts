import {
  keepPresentMentions,
  matchMembers,
  matchRooms,
  offersEveryone,
  withEveryone
} from './mention'

const member = (
  userId: string,
  name: string
): { userId: string; name: string } => ({ userId, name })

const MEMBERS = [
  member('@me:t', 'Clément Guyon'),
  member('@pierre:t', 'Pierre Leblanc'),
  member('@jlepierre:t', 'Jean Lepierre'),
  member('@zoe:t', 'Zoé Martin')
]

describe('matchMembers', () => {
  it('puts a name that starts with the query before one that contains it', () => {
    expect(
      matchMembers(MEMBERS, 'pierre', '@me:t').map(found => found.userId)
    ).toEqual(['@pierre:t', '@jlepierre:t'])
  })

  it('ignores accents and case, and finds the user id', () => {
    expect(matchMembers(MEMBERS, 'zoe', '@me:t')[0]?.userId).toBe('@zoe:t')
    expect(matchMembers(MEMBERS, 'MARTIN', '@me:t')[0]?.userId).toBe('@zoe:t')
  })

  it('finds a member by a Matrix id typed whole, with or without « @ »', () => {
    expect(matchMembers(MEMBERS, '@zoe:t', '@me:t')[0]?.userId).toBe('@zoe:t')
    expect(matchMembers(MEMBERS, 'zoe:t', '@me:t')[0]?.userId).toBe('@zoe:t')
  })

  it('never offers the user themselves, and offers everyone else for « @ »', () => {
    expect(matchMembers(MEMBERS, '', '@me:t')).toHaveLength(3)
    expect(matchMembers(MEMBERS, 'clem', '@me:t')).toEqual([])
  })

  describe('in a big room', () => {
    const crowd = (count: number): ReturnType<typeof member>[] => [
      member('@me:t', 'Clément Guyon'),
      ...Array.from(
        { length: count },
        (_, index): ReturnType<typeof member> => {
          const n = String(index + 1).padStart(2, '0')
          return member(`@person${n}:t`, `Person ${n}`)
        }
      )
    ]

    it('offers up to 25 people after a bare « @ », best first, never the user', () => {
      const found = matchMembers(crowd(30), '', '@me:t')

      expect(found).toHaveLength(25)
      expect(found.map(person => person.name)).toEqual(
        Array.from(
          { length: 25 },
          (_, index) => `Person ${String(index + 1).padStart(2, '0')}`
        )
      )
      expect(found.some(person => person.userId === '@me:t')).toBe(false)
    })

    it('offers every one of 10 people', () => {
      expect(matchMembers(crowd(10), '', '@me:t')).toHaveLength(10)
    })
  })
})

describe('keepPresentMentions', () => {
  it('drops a mention erased from the text and keeps each person once', () => {
    const pierre = { userId: '@pierre:t', name: 'Pierre Leblanc' }
    const zoe = { userId: '@zoe:t', name: 'Zoé Martin' }

    expect(
      keepPresentMentions('Pierre Leblanc, see this', [pierre, zoe, pierre])
    ).toEqual([pierre])
  })
})

describe('offersEveryone', () => {
  it('offers « @room » for a word of it, « all » or « everyone », never a bare « @ »', () => {
    expect(['r', 'Ro', 'room', 'al', 'every'].every(offersEveryone)).toBe(true)
    expect(['', 'rooms', 'bob'].some(offersEveryone)).toBe(false)
  })
})

describe('withEveryone', () => {
  it('puts « @room » first by name, last after a bare « @ », never without the right', () => {
    expect(withEveryone(['bob'], '@room', 'ro', true)).toEqual(['@room', 'bob'])
    expect(withEveryone(['bob'], '@room', '', true)).toEqual(['bob', '@room'])
    expect(withEveryone([], '@room', '', true)).toEqual([])
    expect(withEveryone(['bob'], '@room', 'bo', true)).toEqual(['bob'])
    expect(withEveryone(['bob'], '@room', 'ro', false)).toEqual(['bob'])
  })
})

describe('matchRooms', () => {
  const rooms = (count: number) =>
    Array.from({ length: count }, (_, i) => ({
      id: `!r${i}:x`,
      name: `Room ${i}`
    }))

  it('offers up to 25 rooms after a bare « # »', () => {
    expect(matchRooms(rooms(40), '')).toHaveLength(25)
  })

  it('offers every room when there are fewer than 25', () => {
    expect(matchRooms(rooms(10), '')).toHaveLength(10)
  })
})
