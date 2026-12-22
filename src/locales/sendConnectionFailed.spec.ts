import de from './de.json'
import en from './en.json'
import es from './es.json'
import fr from './fr.json'
import itLocale from './it.json'
import ru from './ru.json'
import vi from './vi.json'

const errorsOf = (dictionary: unknown): Record<string, string> =>
  (dictionary as { errors: Record<string, string> }).errors
const OTHERS = [fr, de, es, itLocale, ru, vi]

describe('the sentence of a send that did not reach the server', () => {
  it('says the server cannot be reached', () => {
    expect(errorsOf(en).connection_failed).toMatch(/Couldn’t reach the server/)
    expect(errorsOf(fr).connection_failed).toMatch(/injoignable/)
  })

  it('is translated in the six other languages', () => {
    for (const dictionary of OTHERS) {
      expect(errorsOf(dictionary).connection_failed).toBeTruthy()
      expect(errorsOf(dictionary).connection_failed).not.toBe(
        errorsOf(en).connection_failed
      )
    }
  })

  it('is never the sentence of a refusal', () => {
    for (const dictionary of [en, ...OTHERS]) {
      expect(errorsOf(dictionary).connection_failed).not.toBe(
        errorsOf(dictionary).request_failed
      )
    }
  })
})
