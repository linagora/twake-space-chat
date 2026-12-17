import de from './de.json'
import en from './en.json'
import es from './es.json'
import fr from './fr.json'
import itLocale from './it.json'
import ru from './ru.json'
import vi from './vi.json'

// A person whose server does not answer is not said to be an account nobody
// holds, and the text of an unknown account proposes the deletion only where
// it can be done: a sentence for each, in the seven languages.

const unreachableIn = (dictionary: { errors: object }): string | undefined =>
  (dictionary.errors as Record<string, string>).server_unreachable
const unknownIn = (dictionary: { contacts: object }): string | undefined =>
  (dictionary.contacts as Record<string, string>).unknownAccount

const OTHERS = { de, es, fr, it: itLocale, ru, vi }

describe('a person who cannot be reached', () => {
  it('reads in English as the need words it', () => {
    expect(unreachableIn(en)).toBe(
      'Couldn’t reach this person’s server. Check their Matrix ID or try again later.'
    )
    expect(unknownIn(en)).toBe(
      'No account found for %{id}. Check the Matrix ID.'
    )
  })

  it.each(Object.entries(OTHERS))(
    'is said in its own language in « %s », the id kept',
    (_, dictionary) => {
      expect(unreachableIn(dictionary)).toBeTruthy()
      expect(unreachableIn(dictionary)).not.toBe(unreachableIn(en))
      expect(unknownIn(dictionary)).toContain('%{id}')
      expect(unknownIn(dictionary)).not.toBe(unknownIn(en))
      // The sentence that proposes the deletion is another one
      expect(unknownIn(dictionary)).not.toBe(dictionary.contacts.unknownUser)
    }
  )
})
