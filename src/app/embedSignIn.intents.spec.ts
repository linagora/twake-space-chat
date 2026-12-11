import { isEmbedded } from './embedSignIn'

// The page of the intent SHARE (`/intents`) is framed by Twake Mail, as
// `/embed/` is by Twake Space: the identity provider refuses its portal in a
// frame, so the page never navigates for the SSO; it signs in in a hidden
// frame, then a popup (embedSignIn.ts). Pinned: `isEmbedded` is the test.
describe('the sign-in of the page of an intent', () => {
  it('is the mode of the frame, as the embed routes', () => {
    expect(isEmbedded('/intents')).toBe(true)
  })

  it('leaves the rooms of the app alone', () => {
    expect(isEmbedded('/rooms/!a:t')).toBe(false)
    expect(isEmbedded('/intents-of-the-day')).toBe(false)
  })
})
