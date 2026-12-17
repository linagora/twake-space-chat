import de from './de.json'
import en from './en.json'
import es from './es.json'
import fr from './fr.json'
import itLocale from './it.json'
import ru from './ru.json'
import vi from './vi.json'

const unreachableIn = (dictionary: { errors: object }): string | undefined =>
  (dictionary.errors as Record<string, string>).server_unreachable
const unknownIn = (dictionary: { contacts: object }): string | undefined =>
  (dictionary.contacts as Record<string, string>).unknownAccount

const OTHERS = { de, es, fr, it: itLocale, ru, vi }

describe('a person who cannot be reached', () => {
  it('reads in English as the need words it', () => {
    expect(unreachableIn(en)).toBe(
      "This person's server does not answer: check the ID, or try again later."
    )
    expect(unknownIn(en)).toBe('No account answers to %{id}: check the ID.')
  })

  it.each(Object.entries(OTHERS))(
    'is said in its own language in « %s », the id kept',
    (_, dictionary) => {
      expect(unreachableIn(dictionary)).toBeTruthy()
      expect(unreachableIn(dictionary)).not.toBe(unreachableIn(en))
      expect(unknownIn(dictionary)).toContain('%{id}')
      expect(unknownIn(dictionary)).not.toBe(unknownIn(en))
      expect(unknownIn(dictionary)).not.toBe(dictionary.contacts.unknownUser)
    }
  )
})
