import { isTranslatable, type Message } from './message'
import { type ScribePrompt } from './scribe'

type Language = 'fr' | 'en' | 'de' | 'es' | 'it' | 'ru' | 'mn' | 'vi'

/** The languages told apart by their common words. */
type LatinLanguage = 'fr' | 'en' | 'de' | 'es' | 'it'

const LANGUAGE_OF: Partial<Record<ScribePrompt, Language>> = {
  'translate-french': 'fr',
  'translate-english': 'en',
  'translate-russian': 'ru',
  'translate-vietnamese': 'vi',
  'translate-german': 'de',
  'translate-spanish': 'es',
  'translate-italian': 'it',
  'translate-mongolian': 'mn'
}

// ponytail: a few stopwords and scripts, not a language detector. It tells
// apart the languages of the Scribe on a sentence; anything it is not sure
// of is left alone (null), so the brake errs on « no request »
const STOPWORDS: Record<LatinLanguage, ReadonlySet<string>> = {
  fr: new Set(
    "le la les de des du un une et est pas que qui pour dans sur avec ce je tu nous vous il elle on mais ou ça c'est".split(
      ' '
    )
  ),
  en: new Set(
    'the a an and is are not that which for in on with this i you we he she it but or to of'.split(
      ' '
    )
  ),
  de: new Set(
    'der die das den dem und ist sind nicht ein eine einen ich du er wir ihr mit zu von auf für im dass aber oder auch noch wie bei uns'.split(
      ' '
    )
  ),
  es: new Set(
    'el la los las de del al que y en un una es por con no se lo le para su como pero más muy yo nosotros está son hay este esta'.split(
      ' '
    )
  ),
  it: new Set(
    'il lo la gli le di del della che e è un una per con non sono si mi ma come anche questo questa ho ha io noi voi'.split(
      ' '
    )
  )
}

/** Letters only Vietnamese writes, tone marks included. */
const VIETNAMESE = /[ơưăđạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹ]/u

/** The two Cyrillic letters of Mongolian that Russian does not write. */
const MONGOLIAN = /[өү]/u

const MIN_WORDS = 4
const MIN_HITS = 2

/** A language by its stopwords: a clear winner, else null. */
function guessByStopwords(text: string): LatinLanguage | null {
  const words =
    text
      .replace(/https?:\/\/\S+/gu, ' ')
      .replace(/’/gu, "'")
      .match(/[\p{Script=Latin}']+/gu) ?? []
  if (words.length < MIN_WORDS) return null
  const [best, second] = (Object.keys(STOPWORDS) as LatinLanguage[])
    .map(language => ({
      language,
      hits: words.filter(word => STOPWORDS[language].has(word)).length
    }))
    .sort((a, b) => b.hits - a.hits)
  if (best === undefined || best.hits < MIN_HITS) return null
  return best.hits > (second?.hits ?? 0) ? best.language : null
}

function guessLanguage(text: string): Language | null {
  const lower = text.toLowerCase()
  const letters = lower.match(/\p{L}/gu) ?? []
  const cyrillic = letters.filter(letter =>
    /\p{Script=Cyrillic}/u.test(letter)
  ).length
  // Mongolian without ө nor ү reads as Russian: nothing else tells them apart
  if (letters.length > 0 && cyrillic * 2 > letters.length)
    return MONGOLIAN.test(lower) ? 'mn' : 'ru'
  if (VIETNAMESE.test(lower)) return 'vi'
  return guessByStopwords(lower)
}

/**
 * Whether a text is already in the language of a translate prompt: true, it
 * is (no translation), false, it is clearly another one (translate), null,
 * cannot tell: too short, emoji or links only, a tie (no translation either).
 * Conservative on purpose: every false costs a request to the Scribe (D617).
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
