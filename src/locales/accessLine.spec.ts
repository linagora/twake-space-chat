import de from './de.json'
import en from './en.json'
import es from './es.json'
import fr from './fr.json'
import itLocale from './it.json'
import ru from './ru.json'
import vi from './vi.json'

// The access line under « N members » (info of a room, Clément, 2026-11-17):
// `info.accessLine.{invite,knock,public,other}`, in the seven languages.
const KEYS = ['invite', 'knock', 'public', 'other'] as const
const OTHERS = { fr, de, es, it: itLocale, ru, vi } as const

interface Dict {
  info: { accessLine?: Record<string, string> }
}

describe('info.accessLine in each language', () => {
  it('reads in English', () => {
    expect((en as Dict).info.accessLine).toEqual({
      invite: 'Private · Invite only',
      knock: 'Private · On request',
      public: 'Public',
      other: 'Space members'
    })
  })

  it('reads in French', () => {
    expect((fr as Dict).info.accessLine).toEqual({
      invite: 'Privé · Sur invitation',
      knock: 'Privé · Sur demande',
      public: 'Public',
      other: "Membres d'un Space"
    })
  })

  it.each(Object.entries(OTHERS))('has the four lines in %s', (_l, dict) => {
    const lines = (dict as Dict).info.accessLine
    for (const key of KEYS) {
      expect(typeof lines?.[key]).toBe('string')
      expect(lines?.[key]).not.toBe('')
    }
  })

  it.each(Object.entries(OTHERS))(
    'keeps « Private · … » as two parts and names the product « Space » in %s',
    (_l, dict) => {
      const lines = (dict as Dict).info.accessLine
      expect(lines?.invite).toContain(' · ')
      expect(lines?.knock).toContain(' · ')
      expect(lines?.other).toContain('Space')
    }
  )
})
