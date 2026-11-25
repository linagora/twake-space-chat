import en from './en.json'
import fr from './fr.json'

// Clément, 2026-11-25: the profile of a bot says what sets it apart from a
// person, under its name
describe('the note of the profile of a bot (profile.botNote)', () => {
  it('reads « Automated account: no calls or direct messages » in English', () => {
    expect(en.profile.botNote).toBe(
      'Automated account: no calls or direct messages'
    )
  })

  it('reads « Compte automatisé : ni appel ni message direct » in French', () => {
    expect(fr.profile.botNote).toBe(
      'Compte automatisé : ni appel ni message direct'
    )
  })
})
