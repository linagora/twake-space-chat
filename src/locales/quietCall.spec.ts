import de from '@/locales/de.json'
import en from '@/locales/en.json'
import es from '@/locales/es.json'
import fr from '@/locales/fr.json'
import itLocale from '@/locales/it.json'
import ru from '@/locales/ru.json'
import vi from '@/locales/vi.json'

/*
 * Need of 2026-12-10 (Clément): the words of a call started without ringing
 * exist in the seven languages, as `call.start` does.
 */
const read = (dictionary: unknown, path: string): unknown =>
  path
    .split('.')
    .reduce<unknown>(
      (value, key) => (value as Record<string, unknown> | undefined)?.[key],
      dictionary
    )

const KEYS = [
  'call.startQuiet',
  'call.ring',
  'chat.call.startedBy',
  'chat.call.startedByYou',
  'chat.call.ended'
]

describe('the words of a call started without ringing', () => {
  it('exist in the seven languages', () => {
    for (const dictionary of [en, fr, de, es, itLocale, ru, vi]) {
      for (const key of KEYS) {
        expect(typeof read(dictionary, key)).toBe('string')
        expect(read(dictionary, key)).not.toBe('')
      }
    }
  })

  it('say it in English and in French', () => {
    expect(read(en, 'call.startQuiet')).toBe('Without ringing')
    expect(read(fr, 'call.startQuiet')).toBe('Sans sonnerie')
    expect(read(en, 'call.ring')).toBe('Call')
    expect(read(fr, 'call.ring')).toBe('Appeler')
    expect(read(en, 'chat.call.startedBy')).toBe('%{name} started a call')
    expect(read(fr, 'chat.call.startedBy')).toBe('%{name} a lancé un appel')
    expect(read(en, 'chat.call.startedByYou')).toBe('You started a call')
    expect(read(en, 'chat.call.ended')).toBe('Call ended')
    expect(read(fr, 'chat.call.ended')).toBe('Appel terminé')
  })
})
