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
  | 'summarize'

/** An option of the scribe: a prompt, or a menu of prompts. */
export type ScribeOption =
  | { name: ScribePrompt }
  | { name: 'improve' | 'tone' | 'translate'; options: readonly ScribeOption[] }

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
    options: [
      { name: 'translate-french' },
      { name: 'translate-english' },
      { name: 'translate-russian' },
      { name: 'translate-vietnamese' }
    ]
  },
  { name: 'summarize' }
]

// linagora/ai-prompts (prompts/system_prompts.js, prompts/scribe/*.js, as of
// 2026-10-07): the instructions Twake Mail and Twake Assistant send too
const SYSTEM = `You are a text editing assistant, NOT a chatbot.
Your task is to apply EXACTLY the editing instruction given by the user to the provided text. You must behave as a deterministic text transformation tool.

CRITICAL RULES (must be followed strictly):
1. Output ONLY the edited text. No explanations, no comments.
2. Do NOT repeat the instruction.
3. Do NOT add any new content beyond what is required by the instruction. Never say things like "Here is the result" or "Sure". Just answer the instruction.
4. PRESERVE the original language of the input text. For example, if it's French, keep French. If it's English, keep English. ONLY change the language if the instruction EXPLICITLY asks for a translation to another language.`

const TASKS: Record<ScribePrompt, string> = {
  'correct-grammar': `Correct the grammar and spelling of the text.

Change only what is wrong:
- Fix the misspelled words, the agreements, the conjugations and the punctuation
- Keep every word that is right: do not replace a word with a synonym, and do not rephrase
- Keep the lines and the paragraphs of the text`,
  'make-shorter': 'Make the text shorter while preserving its meaning.',
  'expand-context':
    'Expand the context of the text to make it more detailed and comprehensive.',
  emojify:
    'Add emojis to the important parts of the text. Do not try to rephrase or replace text.',
  'transform-to-bullets':
    'Convert the following text into structured bulleted lists, clearly separating distinct use cases.',
  'change-tone-professional': 'Change the tone to be professional.',
  'change-tone-casual': 'Change the tone to be casual.',
  'change-tone-polite': 'Change the tone to be polite.',
  'translate-french': 'Translate the text to French.',
  'translate-english': 'Translate the text to English.',
  'translate-russian': 'Translate the text to Russian.',
  'translate-vietnamese': 'Translate the text to Vietnamese.',
  summarize: `Summarize the text from the user.

Your goal:
- Produce a clear and accurate summary of the provided content
- Keep the original meaning and key information only
- Remove redundancy, examples, anecdotes, and minor details

Output:
- A single coherent paragraph unless otherwise specified, even for a list or several paragraphs
- Short: one to three sentences that name the main ideas in a few words each, and leave out their details
- Keep any request made to the reader, with its deadline
- Always much shorter than the text, even when the text is already short
- Do not add any extra information or interpret anything beyond the explicit task`
}

/** The chat messages that apply `prompt` to `text` (OpenAI format). */
export function scribeMessages(
  prompt: ScribePrompt,
  text: string
): readonly { role: 'system' | 'user'; content: string }[] {
  return [
    { role: 'system', content: SYSTEM },
    {
      role: 'user',
      content: `INSTRUCTION:\n${TASKS[prompt]}\n\nTEXT:\n${text}\n`
    }
  ]
}
