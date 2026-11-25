// « / » at the start of a line offers the block formats (2026-11-25, as
// BlockNote or Notion): Code block, Quote, Bulleted list, Numbered list; at
// the start of the message the bot commands follow them in the same list.
import { type TextFormat } from './applyFormat'
import { FORMAT_ICONS } from './formatIcons'
import { isInCodeBlock } from './isInCodeBlock'
import { ROW_ICON } from './rowButton'
import { type ComposerSuggestion, type ComposerTrigger } from './types'

const BLOCK_FORMATS: readonly TextFormat[] = [
  'code_block',
  'quote',
  'bullet_list',
  'ordered_list'
]

// « / » and what follows it, alone at the start of its line, up to the caret
const SLASH = /(^|\n)\/([^\s/]*)$/

/** The « /query » at the start of the line the caret is in, outside a code block. */
function findSlash(
  text: string,
  caret: number
): { start: number; query: string } | null {
  const match = SLASH.exec(text.slice(0, caret))
  if (!match || isInCodeBlock(text, caret)) return null
  return {
    start: match.index + (match[1] ?? '').length,
    query: match[2] ?? ''
  }
}

/**
 * The triggers of the composer with the « / » of the block formats first.
 *
 * How it works: a plain function called at each render, no hook. Its trigger
 * finds « /query » at the start of a line; each format whose label starts
 * with the query (any case) is a suggestion that, picked, runs `format` over
 * the « /query » typed, as its toolbar button would. Where the bot commands
 * find their word too (the start of the message), their suggestions follow,
 * picked as before (the trigger is a `command` one and passes their
 * `onPicked` on).
 * Used by: Composer.
 *
 * @param format - `Formatting.format`, given the word typed to replace
 */
export function withSlashFormats(
  triggers: readonly ComposerTrigger[],
  labels: { label: string; labelFor: (format: TextFormat) => string },
  format: (
    chosen: TextFormat,
    input: 'pointer' | 'keyboard',
    typed: { from: number; to: number }
  ) => void,
  text: string,
  caret: number
): readonly ComposerTrigger[] {
  const commands = triggers.find(trigger => trigger.kind === 'command')
  const commandWord = commands?.find(text, caret)
  const formatsFor = (query: string): ComposerSuggestion[] =>
    BLOCK_FORMATS.filter(each =>
      labels.labelFor(each).toLowerCase().startsWith(query.toLowerCase())
    ).map(each => {
      const Glyph = FORMAT_ICONS[each]
      return {
        id: `format-${each}`,
        label: labels.labelFor(each),
        detail: labels.label,
        avatar: (
          <Glyph width={ROW_ICON} height={ROW_ICON} fill="currentColor" />
        ),
        run: (from, to, input) => {
          format(each, input, { from, to })
        }
      }
    })
  const slash: ComposerTrigger = {
    kind: 'command',
    // At the start of the message the list keeps the name of the commands
    label: commands && commandWord ? commands.label : labels.label,
    find: findSlash,
    suggest: query => [
      ...formatsFor(query),
      ...(commands && commandWord ? commands.suggest(commandWord.query) : [])
    ],
    onPicked: commands?.onPicked
  }
  return [slash, ...triggers]
}
