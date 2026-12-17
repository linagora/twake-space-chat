import { type TextFormat } from './applyFormat'
import { FORMAT_ICONS } from './formatIcons'
import { isInCodeBlock } from './isInCodeBlock'
import { ROW_ICON } from './rowButton'
import { type SlashAction } from './slashActions'
import { type ComposerSuggestion, type ComposerTrigger } from './types'

const BLOCK_FORMATS: readonly TextFormat[] = [
  'code_block',
  'quote',
  'bullet_list',
  'ordered_list'
]

const SLASH = /(^|\n)\/([^\s/]*)$/

export interface SlashActions {
  label: string
  items: readonly SlashAction[]
  hasText: (from: number, to: number) => boolean
}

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

export function withSlashFormats(
  triggers: readonly ComposerTrigger[],
  labels: { label: string; labelFor: (format: TextFormat) => string },
  format: (
    chosen: TextFormat,
    input: 'pointer' | 'keyboard',
    typed: { from: number; to: number }
  ) => void,
  actions: SlashActions,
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
  const typed = findSlash(text, caret)
  const actionsFor = (query: string): ComposerSuggestion[] =>
    actions.items
      .filter(
        each =>
          each.label.toLowerCase().startsWith(query.toLowerCase()) &&
          (!each.needsText ||
            (typed !== null && actions.hasText(typed.start, caret)))
      )
      .map(each => ({
        id: each.id,
        label: each.label,
        detail: actions.label,
        avatar: each.icon,
        testId: each.testId,
        run: each.run
      }))
  const slash: ComposerTrigger = {
    kind: 'command',
    label: commands && commandWord ? commands.label : labels.label,
    find: findSlash,
    suggest: query => [
      ...formatsFor(query),
      ...actionsFor(query),
      ...(commands && commandWord ? commands.suggest(commandWord.query) : [])
    ],
    onPicked: commands?.onPicked
  }
  return [slash, ...triggers]
}
