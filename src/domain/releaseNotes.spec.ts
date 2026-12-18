import { releaseNotesTarget } from './releaseNotes'

const ORIGIN = 'https://chat.twake.app'

describe('releaseNotesTarget', () => {
  it('opens the room by its id, joined through its server', () => {
    expect(releaseNotesTarget('!notes:twake.app', ORIGIN)).toBe(
      'https://chat.twake.app/rooms/!notes%3Atwake.app?via=twake.app'
    )
  })

  it('opens the room by its alias, joined through its server', () => {
    expect(releaseNotesTarget('#release-notes:twake.app', ORIGIN)).toBe(
      'https://chat.twake.app/rooms/%23release-notes%3Atwake.app?via=twake.app'
    )
  })

  it('keeps the port of the server it joins through', () => {
    expect(releaseNotesTarget('!notes:twake.app:8448', ORIGIN)).toBe(
      'https://chat.twake.app/rooms/!notes%3Atwake.app%3A8448?via=twake.app%3A8448'
    )
  })
})
