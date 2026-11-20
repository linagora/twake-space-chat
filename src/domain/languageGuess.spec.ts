import { aMessage } from '@/test/builders'

import { autoTranslationOf, isLikelyIn } from './languageGuess'
import { TRANSLATE_PROMPTS, type ScribePrompt } from './scribe'

/*
 * Whether a received message is already in the language the reader asked
 * the Scribe for (auto-translate, 2026-11-09): true = already there, skip;
 * false = clearly another language, translate; null = cannot tell, skip.
 * Conservative: in doubt, the Scribe is not asked.
 */

const FRENCH = 'Je pense que la réunion de demain est pour nous'
const ENGLISH = 'I think that the meeting of tomorrow is for you'
const RUSSIAN = 'Всем привет, увидимся завтра на встрече?'
const VIETNAMESE = 'Chúng ta sẽ gặp nhau vào ngày mai nhé'
const GERMAN = 'Ich denke, dass das Treffen morgen für uns ist'
const SPANISH = 'Creo que la reunión de mañana es para nosotros'
const ITALIAN = 'Penso che la riunione di domani sia per noi'
const MONGOLIAN = 'Маргааш өглөө бид хурал дээр уулзах уу?'

const others = (prompt: ScribePrompt): ScribePrompt[] =>
  TRANSLATE_PROMPTS.filter(other => other !== prompt)

describe.each<[string, string, ScribePrompt]>([
  ['Cyrillic', RUSSIAN, 'translate-russian'],
  ['Vietnamese', VIETNAMESE, 'translate-vietnamese'],
  ['French', FRENCH, 'translate-french'],
  ['English', ENGLISH, 'translate-english'],
  ['German', GERMAN, 'translate-german'],
  ['Spanish', SPANISH, 'translate-spanish'],
  ['Italian', ITALIAN, 'translate-italian'],
  ['Mongolian', MONGOLIAN, 'translate-mongolian']
])('a %s message', (_language, text, prompt) => {
  it('is already in its own language: nothing to translate', () => {
    expect(isLikelyIn(text, prompt)).toBe(true)
  })

  it.each(others(prompt))('is clearly not in the language of %s', other => {
    expect(isLikelyIn(text, other)).toBe(false)
  })
})

describe('the letters of a script', () => {
  it('reads a Russian message of one word as Russian: its script says it', () => {
    expect(isLikelyIn('Спасибо!', 'translate-russian')).toBe(true)
    expect(isLikelyIn('Спасибо!', 'translate-english')).toBe(false)
  })

  it('reads a few Cyrillic words in an English sentence as English, not Russian', () => {
    const text = 'We will meet the team of Привет in the office'
    expect(isLikelyIn(text, 'translate-russian')).toBe(false)
    expect(isLikelyIn(text, 'translate-english')).toBe(true)
  })

  it('reads ơ, ư, ă, đ as Vietnamese, however short', () => {
    expect(isLikelyIn('Cảm ơn bạn', 'translate-vietnamese')).toBe(true)
    expect(isLikelyIn('Đúng rồi', 'translate-vietnamese')).toBe(true)
    expect(isLikelyIn('Cảm ơn bạn', 'translate-french')).toBe(false)
  })

  it('reads ө or ү as Mongolian, however short', () => {
    expect(isLikelyIn('Бүгдэд нь баярлалаа', 'translate-mongolian')).toBe(true)
    expect(isLikelyIn('Бүгдэд нь баярлалаа', 'translate-russian')).toBe(false)
  })

  it('reads Mongolian without ө nor ү as Russian: nothing else tells them apart', () => {
    expect(isLikelyIn('Сайн байна уу', 'translate-russian')).toBe(true)
    expect(isLikelyIn('Сайн байна уу', 'translate-mongolian')).toBe(false)
  })

  it('never takes the accents of French (é è à ê ç) for Vietnamese', () => {
    const text = 'Le café est très bon et ça me plaît à la fenêtre'
    expect(isLikelyIn(text, 'translate-vietnamese')).toBe(false)
    expect(isLikelyIn(text, 'translate-french')).toBe(true)
  })
})

describe('the languages of the Latin script, by their common words', () => {
  it('needs a clear winner: more common words of one language, two at least', () => {
    // de, est, pour (fr) against the (en)
    const text = 'Le planning de the sprint est prêt pour lundi'
    expect(isLikelyIn(text, 'translate-french')).toBe(true)
  })

  it('tells Spanish from French, though they share de, la, que', () => {
    // que, la, de (fr, es); es, para (es)
    expect(isLikelyIn(SPANISH, 'translate-french')).toBe(false)
    expect(isLikelyIn(FRENCH, 'translate-spanish')).toBe(false)
  })

  it('cannot tell on a tie', () => {
    // le, la (fr, it); the, a (en)
    const text = 'le chat la maison the dog a house'
    for (const prompt of TRANSLATE_PROMPTS)
      expect(isLikelyIn(text, prompt)).toBeNull()
  })

  it('cannot tell on a single common word', () => {
    // le alone: one hit is no proof
    const text = 'Merci Paul, réunion demain matin au bureau le'
    for (const prompt of TRANSLATE_PROMPTS)
      expect(isLikelyIn(text, prompt)).toBeNull()
  })
})

describe('what cannot be told: the Scribe is not asked', () => {
  it.each([
    ['a message of fewer than four words', 'Merci pour tout'],
    ['a message of fewer than four English words', 'Thanks for that'],
    ['emoji only', '😀 🎉 👍 🔥 🙏'],
    [
      'links only, whatever words their addresses hold',
      'https://the.example/and https://a.example/is https://to.example/of https://le.example/la'
    ],
    ['names and numbers', 'Paul Marie 42 2026 Lyon Paris'],
    ['an empty text', ''],
    ['spaces only', '   ']
  ])('%s', (_case, text) => {
    for (const prompt of TRANSLATE_PROMPTS)
      expect(isLikelyIn(text, prompt)).toBeNull()
  })
})

describe('the thresholds of a guess', () => {
  it('tells a message of exactly four words', () => {
    expect(isLikelyIn('Je pense que oui', 'translate-french')).toBe(true)
  })

  it('cannot tell three words, even two of them common', () => {
    // je, que: two hits, one word short
    for (const prompt of TRANSLATE_PROMPTS)
      expect(isLikelyIn('je sais que', prompt)).toBeNull()
  })

  it('takes two common words as enough for French', () => {
    // je, que: two hits, none of English
    const text = 'Paul pense que je viendrai demain'
    expect(isLikelyIn(text, 'translate-french')).toBe(true)
    expect(isLikelyIn(text, 'translate-english')).toBe(false)
  })

  it('takes two common words as enough for English', () => {
    // that, you: two hits, none of French
    const text = 'Paul thinks that you will come tomorrow'
    expect(isLikelyIn(text, 'translate-english')).toBe(true)
    expect(isLikelyIn(text, 'translate-french')).toBe(false)
  })

  it('reads a single Cyrillic letter as Russian', () => {
    expect(isLikelyIn('Я', 'translate-russian')).toBe(true)
    expect(isLikelyIn('Я', 'translate-english')).toBe(false)
  })

  it('needs more Cyrillic letters than others: half is not Russian', () => {
    // Привет, friend: six letters each
    expect(isLikelyIn('Привет friend', 'translate-russian')).toBeNull()
    expect(isLikelyIn('Привет friends', 'translate-russian')).toBeNull()
    expect(isLikelyIn('Привет frien', 'translate-russian')).toBe(true)
  })
})

describe('the language a message is translated into by itself', () => {
  const FROM_PEER = aMessage({ text: FRENCH })

  it('is the one chosen, for a message of someone else clearly in another', () => {
    expect(autoTranslationOf(FROM_PEER, 'translate-english')).toBe(
      'translate-english'
    )
    expect(
      autoTranslationOf(aMessage({ text: ENGLISH }), 'translate-russian')
    ).toBe('translate-russian')
  })

  it('is none while the automatic translation is off', () => {
    expect(autoTranslationOf(FROM_PEER, null)).toBeUndefined()
  })

  it('is none for a message already in the language chosen', () => {
    expect(autoTranslationOf(FROM_PEER, 'translate-french')).toBeUndefined()
  })

  it('is none for a message whose language cannot be told', () => {
    const short = aMessage({ text: 'Merci pour tout' })
    expect(autoTranslationOf(short, 'translate-english')).toBeUndefined()
  })

  it.each<[string, Parameters<typeof aMessage>[0]]>([
    ['a message of the user', { isOwn: true }],
    ['a message without text', { text: '' }],
    ['a message that cannot be decrypted', { undecryptable: 'missing_keys' }],
    ['a notice', { notice: 'unsupported' }],
    // Drawn as a card: its text is only the fallback of other clients (D769)
    [
      'a meeting of Twake Calendar',
      {
        calendarEvent: {
          uid: 'uid-1',
          title: 'Réunion',
          start: '2026-11-12T09:00:00Z',
          end: '2026-11-12T10:00:00Z',
          allDay: false,
          timeZone: 'Europe/Paris',
          videoConferenceUrl: null,
          url: null,
          attendees: []
        }
      }
    ]
  ])('is none for %s', (_case, overrides) => {
    const message = aMessage({ text: FRENCH, ...overrides })
    expect(autoTranslationOf(message, 'translate-english')).toBeUndefined()
  })
})
