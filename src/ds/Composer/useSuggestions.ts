import { useId, useState, type KeyboardEvent } from 'react'

import { hasCommandModifier } from '../commandModifier'
import { type ComposerSuggestion, type ComposerTrigger } from './types'

function useDismissal(text: string): {
  isDismissed: (start: number) => boolean
  dismiss: (start: number) => void
} {
  const [dismissed, setDismissed] = useState<{
    start: number
    mark: string
  } | null>(null)
  if (dismissed && text.charAt(dismissed.start) !== dismissed.mark) {
    setDismissed(null)
  }
  return {
    isDismissed: start => start === dismissed?.start,
    dismiss: start => {
      setDismissed({ start, mark: text.charAt(start) })
    }
  }
}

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
  handleKey: (event: KeyboardEvent) => boolean
} {
  const listId = useId()
  const [active, setActive] = useState({ text, index: 0 })
  const { isDismissed, dismiss } = useDismissal(text)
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
    trigger && query && !isDismissed(query.start)
      ? trigger.suggest(query.query)
      : []
  const index = active.text === text ? active.index : 0
  const activeIndex = Math.min(index, suggestions.length - 1)

  const pick = (
    suggestion: ComposerSuggestion,
    input: 'keyboard' | 'pointer' = 'pointer'
  ): void => {
    if (!trigger || !query) return
    if (suggestion.run) {
      suggestion.run(query.start, caret, input)
      return
    }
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
      event.stopPropagation()
      dismiss(query.start)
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
