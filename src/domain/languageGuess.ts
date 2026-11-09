import { isTranslatable, type Message } from './message'
import { type ScribePrompt } from './scribe'

type Language = 'fr' | 'en' | 'ru' | 'vi'

const LANGUAGE_OF: Partial<Record<ScribePrompt, Language>> = {
  'translate-french': 'fr',
  'translate-english': 'en',
  'translate-russian': 'ru',
  'translate-vietnamese': 'vi'
}

// ponytail: a few stopwords and scripts, not a language detector. It tells
// apart the four languages of the Scribe on a sentence; anything it is not
// sure of is left alone (null), so the brake errs on « no request »
const STOPWORDS: Record<'fr' | 'en', ReadonlySet<string>> = {
  fr: new Set(
    "le la les de des du un une et est pas que qui pour dans sur avec ce je tu nous vous il elle on mais ou ça c'est".split(
      ' '
    )
  ),
  en: new Set(
    'the a an and is are not that which for in on with this i you we he she it but or to of'.split(
      ' '
    )
  )
}

/** Letters only Vietnamese writes, tone marks included. */
const VIETNAMESE = /[ơưăđạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹ]/u

const MIN_WORDS = 4
const MIN_HITS = 2

/** French or English by their stopwords: a clear winner, else null. */
function guessByStopwords(text: string): 'fr' | 'en' | null {
  const words =
    text
      .replace(/https?:\/\/\S+/gu, ' ')
      .replace(/’/gu, "'")
      .match(/[\p{Script=Latin}']+/gu) ?? []
  if (words.length < MIN_WORDS) return null
  const hits = (language: 'fr' | 'en'): number =>
    words.filter(word => STOPWORDS[language].has(word)).length
  const fr = hits('fr')
  const en = hits('en')
  if (fr > en && fr >= MIN_HITS) return 'fr'
  if (en > fr && en >= MIN_HITS) return 'en'
  return null
}

function guessLanguage(text: string): Language | null {
  const lower = text.toLowerCase()
  const letters = lower.match(/\p{L}/gu) ?? []
  const cyrillic = letters.filter(letter =>
    /\p{Script=Cyrillic}/u.test(letter)
  ).length
  if (letters.length > 0 && cyrillic * 2 > letters.length) return 'ru'
  if (VIETNAMESE.test(lower)) return 'vi'
  return guessByStopwords(lower)
}

/**
 * Whether a text is already in the language of a translate prompt: true, it
 * is (no translation), false, it is clearly another one (translate), null,
 * cannot tell: too short, emoji or links only, a tie (no translation either).
 * Conservative on purpose: every false costs a request to the Scribe (Dxxx).
 */
export function isLikelyIn(text: string, prompt: ScribePrompt): boolean | null {
  const target = LANGUAGE_OF[prompt]
  const guess = guessLanguage(text)
  if (target === undefined || guess === null) return null
  return guess === target
}

/**
 * The language the Scribe translates a message into by itself, the setting
 * on (`prompt`): a text of someone else, clearly in another language;
 * undefined otherwise. Whether the room allows it is the caller's.
 */
export function autoTranslationOf(
  message: Message,
  prompt: ScribePrompt | null
): ScribePrompt | undefined {
  return prompt !== null &&
    isTranslatable(message) &&
    isLikelyIn(message.text, prompt) === false
    ? prompt
    : undefined
}
