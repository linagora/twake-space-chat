import { useId, useState, type KeyboardEvent } from 'react'

import { hasCommandModifier } from '../commandModifier'
import { type ComposerSuggestion, type ComposerTrigger } from './types'

/**
 * The suggestions of the word the caret is in, from the first trigger that
 * finds one. `apply` writes the text with the suggestion in; `onPicked`
 * hears the suggestions of a mention.
 */
export function useSuggestions({
  triggers,
  text,
  caret,
  apply,
  onPicked
}: {
  triggers: readonly ComposerTrigger[]
  text: string
  caret: number
  apply: (next: string, position: number) => void
  onPicked: (suggestion: ComposerSuggestion) => void
}): {
  listId: string
  kind: ComposerTrigger['kind'] | null
  label: string | undefined
  query: string
  suggestions: readonly ComposerSuggestion[]
  activeIndex: number
  pick: (suggestion: ComposerSuggestion, input?: 'keyboard' | 'pointer') => void
  /** Arrows, Enter, Tab, Escape while the list shows; true: handled. */
  handleKey: (event: KeyboardEvent) => boolean
} {
  const listId = useId()
  // The text it was moved in: another text puts it back on the first
  const [active, setActive] = useState({ text, index: 0 })
  // Escape closes the list until another « @ » is typed
  const [dismissedAt, setDismissedAt] = useState<number | null>(null)
  let found: {
    trigger: ComposerTrigger
    found: { start: number; query: string }
  } | null = null
  for (const trigger of triggers) {
    const hit = trigger.find(text, caret)
    if (hit) {
      found = { trigger, found: hit }
      break
    }
  }
  const trigger = found?.trigger
  const query = found?.found
  const suggestions =
    trigger && query && query.start !== dismissedAt
      ? trigger.suggest(query.query)
      : []
  const index = active.text === text ? active.index : 0
  const activeIndex = Math.min(index, suggestions.length - 1)

  const pick = (
    suggestion: ComposerSuggestion,
    input: 'keyboard' | 'pointer' = 'pointer'
  ): void => {
    if (!trigger || !query) return
    // A command keeps its « / »: the text shows what the bot gets
    const inserted =
      suggestion.insert ??
      `${trigger.kind === 'command' ? '/' : ''}${suggestion.label} `
    apply(
      text.slice(0, query.start) + inserted + text.slice(caret),
      query.start + inserted.length
    )
    if (trigger.kind === 'mention' || trigger.kind === 'room') {
      onPicked(suggestion)
    }
    trigger.onPicked?.(suggestion, input)
  }
  const handleKey = (event: KeyboardEvent): boolean => {
    const chosen = suggestions[activeIndex]
    if (!chosen || !query) return false
    const count = suggestions.length
    // Alt+↑/↓ move between rooms (Settings › Shortcuts), not in the list
    if (
      (event.key === 'ArrowDown' || event.key === 'ArrowUp') &&
      !hasCommandModifier(event)
    ) {
      event.preventDefault()
      setActive({
        text,
        index:
          (activeIndex + (event.key === 'ArrowDown' ? 1 : count - 1)) % count
      })
      return true
    }
    if (event.key === 'Enter' || event.key === 'Tab') {
      event.preventDefault()
      pick(chosen, 'keyboard')
      return true
    }
    if (event.key === 'Escape') {
      event.preventDefault()
      // The list alone closes: a dialog around the composer (the caption of
      // a photo) would close on it too, the photo and its caption lost
      event.stopPropagation()
      setDismissedAt(query.start)
      return true
    }
    return false
  }

  return {
    listId,
    kind: trigger?.kind ?? null,
    label: trigger?.label,
    query: query?.query ?? '',
    suggestions,
    activeIndex,
    pick,
    handleKey
  }
}
