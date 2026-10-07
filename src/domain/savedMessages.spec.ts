import { MAX_SAVED, readSavedRefs, withSaved } from './savedMessages'

describe('readSavedRefs', () => {
  it('keeps the valid entries only', () => {
    const good = { roomId: '!a', eventId: '$1', savedAt: 1 }
    expect(
      readSavedRefs({ messages: [good, { roomId: '!a' }, 'x', null] })
    ).toEqual([good])
    expect(readSavedRefs(undefined)).toEqual([])
    expect(readSavedRefs({ messages: 3 })).toEqual([])
  })
})

describe('withSaved', () => {
  it('puts the newest first and forgets one', () => {
    const one = withSaved([], '!a', '$1', true, 1)
    const two = withSaved(one, '!a', '$2', true, 2)
    expect(two.map(ref => ref.eventId)).toEqual(['$2', '$1'])
    expect(withSaved(two, '!a', '$1', true, 3).map(r => r.eventId)).toEqual([
      '$1',
      '$2'
    ])
    expect(withSaved(two, '!a', '$2', false, 4).map(r => r.eventId)).toEqual([
      '$1'
    ])
  })

  it('drops the oldest past the cap', () => {
    let refs = withSaved([], '!a', '$0', true, 0)
    for (let i = 1; i <= MAX_SAVED; i++)
      refs = withSaved(refs, '!a', `$${String(i)}`, true, i)
    expect(refs).toHaveLength(MAX_SAVED)
    expect(refs.at(-1)?.eventId).toBe('$1')
  })
})
