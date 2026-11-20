/**
 * The prompts of the scribe of Twake Assistant about a text (DECISION.md
 * D53): the catalogue of linagora/ai-prompts, by its names, as the
 * assistant arranges them in its own menu (twake-assistant
 * docs/assistant-intent.md).
 */
export type ScribePrompt =
  | 'correct-grammar'
  | 'make-shorter'
  | 'expand-context'
  | 'emojify'
  | 'transform-to-bullets'
  | 'change-tone-professional'
  | 'change-tone-casual'
  | 'change-tone-polite'
  | 'translate-french'
  | 'translate-english'
  | 'translate-russian'
  | 'translate-vietnamese'
  | 'translate-german'
  | 'translate-spanish'
  | 'translate-italian'
  | 'translate-mongolian'
  | 'summarize'

/** An option of the scribe: a prompt, or a menu of prompts. */
export type ScribeOption =
  | { name: ScribePrompt }
  | { name: 'improve' | 'tone' | 'translate'; options: readonly ScribeOption[] }

/** The languages the Scribe translates into, in the order of its menu. */
export const TRANSLATE_PROMPTS = [
  'translate-french',
  'translate-english',
  'translate-russian',
  'translate-vietnamese',
  'translate-german',
  'translate-spanish',
  'translate-italian',
  'translate-mongolian'
] as const satisfies readonly ScribePrompt[]

/**
 * The language of the automatic translation in the content of its account
 * data (D617): null when off, absent or malformed, the safe default.
 */
export function readAutoTranslate(content: unknown): ScribePrompt | null {
  if (typeof content !== 'object' || content === null) return null
  const { enabled, prompt } = content as Record<string, unknown>
  return enabled === true
    ? (TRANSLATE_PROMPTS.find(name => name === prompt) ?? null)
    : null
}

export const SCRIBE_OPTIONS: readonly ScribeOption[] = [
  { name: 'correct-grammar' },
  {
    name: 'improve',
    options: [
      { name: 'make-shorter' },
      { name: 'expand-context' },
      { name: 'emojify' },
      { name: 'transform-to-bullets' }
    ]
  },
  {
    name: 'tone',
    options: [
      { name: 'change-tone-professional' },
      { name: 'change-tone-casual' },
      { name: 'change-tone-polite' }
    ]
  },
  {
    name: 'translate',
    options: TRANSLATE_PROMPTS.map(name => ({ name }))
  },
  { name: 'summarize' }
]
