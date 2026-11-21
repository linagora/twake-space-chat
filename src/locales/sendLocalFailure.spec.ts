import de from './de.json'
import en from './en.json'
import es from './es.json'
import fr from './fr.json'
import itLocale from './it.json'
import ru from './ru.json'
import vi from './vi.json'

// chat-ng, 2026-11-21: the browser had wiped the storage of the app and no
// message left it, yet the user read « The server did not accept the
// request ». The sentence of `local_failure`, shown after « The action
// failed. », says this browser could not send and to reload the page, in the
// seven languages, and never blames the server.

const errorsOf = (dictionary: unknown): Record<string, string> =>
  (dictionary as { errors: Record<string, string> }).errors
const OTHERS = [fr, de, es, itLocale, ru, vi]

describe('the sentence of a send that failed inside the browser', () => {
  it('says this browser could not send the message, and to reload the page', () => {
    expect(errorsOf(en).local_failure).toBe(
      'This browser could not send the message. Reload the page.'
    )
    expect(errorsOf(fr).local_failure).toBe(
      'Ce navigateur n’a pas pu envoyer le message. Rechargez la page.'
    )
  })

  it('is translated in the six other languages', () => {
    for (const dictionary of OTHERS) {
      expect(errorsOf(dictionary).local_failure).toBeTruthy()
      expect(errorsOf(dictionary).local_failure).not.toBe(
        errorsOf(en).local_failure
      )
    }
  })

  it('is neither the sentence of a refusal nor of a server out of reach', () => {
    for (const dictionary of [en, ...OTHERS]) {
      const errors = errorsOf(dictionary)
      expect(errors.local_failure).toBeTruthy()
      expect(errors.local_failure).not.toBe(errors.request_failed)
      expect(errors.local_failure).not.toBe(errors.connection_failed)
    }
  })

  it('never blames the server, in the two languages read here', () => {
    expect(errorsOf(en).local_failure).not.toMatch(/server/i)
    expect(errorsOf(fr).local_failure).not.toMatch(/serveur/i)
  })
})
