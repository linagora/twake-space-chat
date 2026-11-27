import de from './de.json'
import en from './en.json'
import es from './es.json'
import fr from './fr.json'
import it_ from './it.json'
import ru from './ru.json'
import vi from './vi.json'

// The « @ » button of the unread mentions says what it does and how many wait,
// in every language of the app
describe.each(Object.entries({ de, en, es, fr, it: it_, ru, vi }))(
  'the words of the « @ » button in %s',
  (_lang, locale) => {
    const chat: Record<string, unknown> = locale.chat

    it('names the button', () => {
      expect(chat.jumpToMention).toEqual(expect.stringMatching(/\S/))
    })

    it('counts the unread mentions', () => {
      expect(chat.unreadMentions).toEqual(
        expect.stringContaining('%{smart_count}')
      )
    })
  }
)
