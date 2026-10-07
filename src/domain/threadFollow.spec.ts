import {
  MAX_THREAD_PREFS,
  readThreadPrefs,
  resolveThreadFollow,
  withThreadPref
} from './threadFollow'

describe('readThreadPrefs', () => {
  it('keeps the valid entries only', () => {
    const good = { roomId: '!a', threadId: '$1', pref: 'mute' }
    expect(
      readThreadPrefs({
        threads: [good, { roomId: '!a', threadId: '$2', pref: 'x' }, 'x']
      })
    ).toEqual([good])
    expect(readThreadPrefs(undefined)).toEqual([])
  })
})

describe('withThreadPref', () => {
  it('replaces the choice of a thread and caps the list', () => {
    const one = withThreadPref([], '!a', '$1', 'follow')
    const two = withThreadPref(one, '!a', '$1', 'mute')
    expect(two).toEqual([{ roomId: '!a', threadId: '$1', pref: 'mute' }])
    let entries = two
    for (let i = 0; i <= MAX_THREAD_PREFS; i++)
      entries = withThreadPref(entries, '!a', `$x${String(i)}`, 'follow')
    expect(entries).toHaveLength(MAX_THREAD_PREFS)
  })
})

describe('resolveThreadFollow', () => {
  it('lets the choice beat taking part', () => {
    expect(resolveThreadFollow(true, undefined)).toEqual({
      isFollowing: true,
      isMuted: false
    })
    expect(resolveThreadFollow(false, 'follow').isFollowing).toBe(true)
    expect(resolveThreadFollow(true, 'unfollow').isFollowing).toBe(false)
    expect(resolveThreadFollow(false, 'mute')).toEqual({
      isFollowing: true,
      isMuted: true
    })
  })
})
