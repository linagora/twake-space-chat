import de from './de.json'
import en from './en.json'
import es from './es.json'
import fr from './fr.json'
import itLocale from './it.json'
import ru from './ru.json'
import vi from './vi.json'

// Clément, 2026-11-27: the Translate menu, and the language of the automatic
// translation, show the name of the language alone, capitalised, without
// « Into », « En », « Ins »…

// In each list: French, English, Russian, Vietnamese, German, Spanish,
// Italian, Mongolian
const LOCALES = [
  [
    'en',
    en,
    'French, English, Russian, Vietnamese, German, Spanish, Italian, Mongolian'
  ],
  [
    'fr',
    fr,
    'Français, Anglais, Russe, Vietnamien, Allemand, Espagnol, Italien, Mongol'
  ],
  [
    'de',
    de,
    'Französisch, Englisch, Russisch, Vietnamesisch, Deutsch, Spanisch, Italienisch, Mongolisch'
  ],
  [
    'es',
    es,
    'Francés, Inglés, Ruso, Vietnamita, Alemán, Español, Italiano, Mongol'
  ],
  [
    'it',
    itLocale,
    'Francese, Inglese, Russo, Vietnamita, Tedesco, Spagnolo, Italiano, Mongolo'
  ],
  [
    'ru',
    ru,
    'Французский, Английский, Русский, Вьетнамский, Немецкий, Испанский, Итальянский, Монгольский'
  ],
  [
    'vi',
    vi,
    'Tiếng Pháp, Tiếng Anh, Tiếng Nga, Tiếng Việt, Tiếng Đức, Tiếng Tây Ban Nha, Tiếng Ý, Tiếng Mông Cổ'
  ]
] as const

describe('the languages of the Translate menu', () => {
  it.each(LOCALES)(
    'are named alone, without a preposition, in %s',
    (_lang, dictionary, names) => {
      const options = dictionary.scribe.option

      expect(
        [
          options['translate-french'],
          options['translate-english'],
          options['translate-russian'],
          options['translate-vietnamese'],
          options['translate-german'],
          options['translate-spanish'],
          options['translate-italian'],
          options['translate-mongolian']
        ].join(', ')
      ).toBe(names)
    }
  )
})
