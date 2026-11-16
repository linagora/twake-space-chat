import de from './de.json'
import en from './en.json'
import es from './es.json'
import fr from './fr.json'
import itLocale from './it.json'
import ru from './ru.json'
import vi from './vi.json'

// Issue #1204: the two sentences of a refused invitation, in the seven
// languages (twake-react-app section 6): English as the need words it, the
// others written in their own language, never a copy of the English.

const SENTENCES = {
  federation_restricted:
    'Unable to invite this user. Communication between your servers is restricted.',
  invite_rejected: 'Unable to add this user. The server rejected the invitation'
} as const

const errorsOf = (dictionary: { errors: object }): Record<string, string> =>
  dictionary.errors as Record<string, string>

describe('the errors of a refused invitation', () => {
  it.each(Object.entries(SENTENCES))(
    'says « %s » as the need words it',
    (key, text) => {
      expect(errorsOf(en)[key]).toBe(text)
    }
  )

  it.each(Object.keys(SENTENCES))(
    'translates « %s » in the six other languages',
    key => {
      for (const dictionary of [fr, de, es, itLocale, ru, vi]) {
        const text = errorsOf(dictionary)[key]
        expect(text).toBeTruthy()
        expect(text).not.toBe(errorsOf(en)[key])
      }
    }
  )
})
