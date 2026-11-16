import de from './de.json'
import en from './en.json'
import es from './es.json'
import fr from './fr.json'
import itLocale from './it.json'
import ru from './ru.json'
import vi from './vi.json'

// Issue #1202: the sentence of a space nested too deeply, in the seven
// languages (twake-react-app section 6): English as the need words it, the
// others written in their own language, never a copy of the English.

const errorsOf = (dictionary: { errors: object }): Record<string, string> =>
  dictionary.errors as Record<string, string>

describe('the error of a space nested too deeply', () => {
  it('says it as the need words it', () => {
    expect(errorsOf(en).space_too_deep).toBe(
      'This space is nested too deeply. Try creating your new space at a higher level.'
    )
  })

  it('is translated in the six other languages', () => {
    for (const dictionary of [fr, de, es, itLocale, ru, vi]) {
      const text = errorsOf(dictionary).space_too_deep
      expect(text).toBeTruthy()
      expect(text).not.toBe(errorsOf(en).space_too_deep)
    }
  })
})
