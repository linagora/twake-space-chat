import de from '@/locales/de.json'
import en from '@/locales/en.json'
import es from '@/locales/es.json'
import fr from '@/locales/fr.json'
import itLocale from '@/locales/it.json'
import ru from '@/locales/ru.json'
import vi from '@/locales/vi.json'

// Sentry 407: the toast of a sound the browser cannot play, beside
// `chat.videoUnplayable`, in the seven languages.
const LOCALES = { de, en, es, fr, it: itLocale, ru, vi }

describe('chat.audioUnplayable', () => {
  it.each(Object.entries(LOCALES))('is written in %s', (_name, dictionary) => {
    const text = (dictionary.chat as Record<string, unknown>).audioUnplayable

    expect(typeof text === 'string' && text.length > 0).toBe(true)
  })
})
