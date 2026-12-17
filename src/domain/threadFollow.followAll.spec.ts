import { resolveThreadFollow } from './threadFollow'

describe('following a thread in a room that follows every thread', () => {
  it('follows a thread the user never wrote in', () => {
    expect(resolveThreadFollow(false, undefined, true)).toEqual({
      isFollowing: true,
      isMuted: false
    })
  })

  it('follows a thread the user takes part in, as before', () => {
    expect(resolveThreadFollow(true, undefined, true)).toEqual({
      isFollowing: true,
      isMuted: false
    })
  })

  it('leaves a thread the user unfollowed unfollowed', () => {
    expect(resolveThreadFollow(false, 'unfollow', true)).toEqual({
      isFollowing: false,
      isMuted: false
    })
    expect(resolveThreadFollow(true, 'unfollow', true)).toEqual({
      isFollowing: false,
      isMuted: false
    })
  })

  it('keeps a muted thread muted', () => {
    expect(resolveThreadFollow(false, 'mute', true)).toEqual({
      isFollowing: true,
      isMuted: true
    })
  })
})

describe('following a thread in a room that does not follow every thread', () => {
  it('lets taking part decide, as before', () => {
    expect(resolveThreadFollow(false, undefined, false)).toEqual({
      isFollowing: false,
      isMuted: false
    })
    expect(resolveThreadFollow(true, undefined, false)).toEqual({
      isFollowing: true,
      isMuted: false
    })
  })

  it('is the case when the room says nothing of it', () => {
    expect(resolveThreadFollow(false, undefined)).toEqual({
      isFollowing: false,
      isMuted: false
    })
  })
})
