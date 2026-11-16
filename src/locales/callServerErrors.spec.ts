import de from './de.json'
import en from './en.json'
import es from './es.json'
import fr from './fr.json'
import itLocale from './it.json'
import ru from './ru.json'
import vi from './vi.json'

// Issue #1245: a call that cannot start says which of the three causes it
// is, in the seven languages (twake-react-app section 6): English as the
// need words it, the others in their own language, never a copy of English.

interface Dictionary {
  call: { error: Record<string, string> }
}
const errorsOf = (dictionary: unknown): Record<string, string> =>
  (dictionary as Dictionary).call.error

const NEW_CODES = ['token_refused', 'token_bad_response'] as const
const OTHERS = [fr, de, es, itLocale, ru, vi]

describe('the errors of a call server that fails', () => {
  it('says « refused » when the call server answered with an error', () => {
    expect(errorsOf(en).token_refused).toMatch(/refused/i)
  })

  it('says the answer was not understood when it is no call server', () => {
    expect(errorsOf(en).token_bad_response).toMatch(
      /unexpected|invalid|not understood|could not be read/i
    )
  })

  it('keeps « could not be reached » for the unreachable server', () => {
    expect(errorsOf(en).connection_failed).toMatch(/could not be reached/i)
  })

  it('tells the three causes with three different sentences', () => {
    const sentences = [
      errorsOf(en).token_refused,
      errorsOf(en).token_bad_response,
      errorsOf(en).connection_failed
    ]
    expect(new Set(sentences).size).toBe(3)
  })

  it.each(NEW_CODES)('translates « %s » in the six other languages', code => {
    for (const dictionary of OTHERS) {
      const text = errorsOf(dictionary)[code]
      expect(text).toBeTruthy()
      expect(text).not.toBe(errorsOf(en)[code])
    }
  })

  it.each(NEW_CODES)(
    'gives « %s » its own sentence in every language',
    code => {
      for (const dictionary of [en, ...OTHERS]) {
        const errors = errorsOf(dictionary)
        expect(errors[code]).toBeTruthy()
        expect(errors[code]).not.toBe(errors.token_failed)
        expect(errors[code]).not.toBe(errors.connection_failed)
      }
    }
  )
})
