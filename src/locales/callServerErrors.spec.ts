import de from './de.json'
import en from './en.json'
import es from './es.json'
import fr from './fr.json'
import itLocale from './it.json'
import ru from './ru.json'
import vi from './vi.json'

// Issue #1245 (D703, then Dxxx): a call that cannot start says which of the
// four causes it is, in the seven languages (twake-react-app section 6):
// English as the need words it, the others in their own language, never a
// copy of English. A refusal shows the HTTP status, discreetly: « (error 502) ».

interface Dictionary {
  call: { error: Record<string, string> }
}
const errorsOf = (dictionary: unknown): Record<string, string> =>
  (dictionary as Dictionary).call.error

const CAUSES = [
  'token_refused',
  'token_bad_response',
  'connection_failed',
  'token_timeout'
] as const
const OTHERS = [fr, de, es, itLocale, ru, vi]

describe('the errors of a call server that fails', () => {
  it('says « refused », with the status as « (error 502) »', () => {
    expect(errorsOf(en).token_refused).toMatch(
      /^The call server refused the call\b.*\(error %\{status\}\)/
    )
  })

  it('says to check the connection when the server cannot be reached', () => {
    expect(errorsOf(en).connection_failed).toBe(
      "The call server can't be reached. Check your connection."
    )
  })

  it('says the server did not answer in time, and to try again', () => {
    expect(errorsOf(en).token_timeout).toBe(
      'The call server did not answer in time. Try again.'
    )
  })

  it('says the app cannot use the answer when it is no call server', () => {
    expect(errorsOf(en).token_bad_response).toBe(
      "The call server gave an answer the app can't use."
    )
  })

  it.each(CAUSES)('translates « %s » in the six other languages', code => {
    for (const dictionary of OTHERS) {
      const text = errorsOf(dictionary)[code]
      expect(text).toBeTruthy()
      expect(text).not.toBe(errorsOf(en)[code])
    }
  })

  it('gives each cause its own sentence in every language', () => {
    for (const dictionary of [en, ...OTHERS]) {
      const errors = errorsOf(dictionary)
      const sentences = [...CAUSES, 'token_failed'].map(code => errors[code])
      expect(new Set(sentences).size).toBe(sentences.length)
    }
  })

  it('shows the status of a refusal in every language', () => {
    for (const dictionary of [en, ...OTHERS]) {
      expect(errorsOf(dictionary).token_refused).toContain('%{status}')
    }
  })
})
