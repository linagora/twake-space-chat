import { isEmbedded, isSpaceEmbed } from './embedSignIn'

describe('the sign-in of the page of an intent', () => {
  it('is the mode of the frame, as the embed routes', () => {
    expect(isEmbedded('/intents')).toBe(true)
    expect(isSpaceEmbed('/intents')).toBe(false)
    expect(isSpaceEmbed('/embed/rooms/!a:t')).toBe(true)
  })

  it('leaves the rooms of the app alone', () => {
    expect(isEmbedded('/rooms/!a:t')).toBe(false)
    expect(isEmbedded('/intents/chat')).toBe(false)
    expect(isEmbedded('/intents-of-the-day')).toBe(false)
  })
})
