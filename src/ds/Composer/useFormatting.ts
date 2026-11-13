import { useId, useState, type KeyboardEvent } from 'react'

import { type FieldHandle } from './MarkdownField'
import {
  applyFormat,
  linkChange,
  linkTarget,
  type LinkTarget,
  FORMATS,
  formatOfKey,
  type TextFormat
} from './applyFormat'
import { type ComposerLayout } from './types'

export const IS_MAC =
  typeof navigator !== 'undefined' &&
  /Mac|iPhone|iPad/.test(navigator.userAgent)

// The row of the new composer: every format but the lists, a Markdown habit
// with no button (need of 2026-11-13); the classic bar has them all (D506)
const SHOWN_FORMATS = FORMATS.filter(
  ({ format }) => format !== 'bullet_list' && format !== 'ordered_list'
)

export interface Formatting {
  id: string
  /** The one tool unfolded in the row of the composer, if any. */
  tool: 'scribe' | 'formats' | null
  isScribeBusy: boolean
  toggleScribe: () => void
  toggleFormats: () => void
  pickScribe: (prompt: string) => void
  shownFormats: typeof FORMATS
  activeFormat: number
  setActiveFormat: (index: number) => void
  format: (format: TextFormat, method: 'pointer' | 'keyboard') => void
  /** A shortcut of the toolbar pressed in the text; true: handled. */
  handleShortcut: (event: KeyboardEvent) => boolean
  /** The link being added or edited in the dialog; null: closed. */
  link: LinkTarget | null
  /** Writes the link, then the caret goes after it. */
  submitLink: (label: string, url: string) => void
  /** Closes the dialog, the focus back in the text. */
  closeLink: () => void
}

/**
 * The Scribe's work in progress: `pickScribe` sends the message with the
 * prompt and writes the answer back (`replaceText`) if there is one.
 *
 * Used by: useFormatting.
 */
function useScribePick(
  scribe:
    | { onPick: (prompt: string, text: string) => Promise<string | null> }
    | undefined,
  message: string,
  replaceText: (next: string) => void
): { isScribeBusy: boolean; pickScribe: (prompt: string) => void } {
  const [isScribeBusy, setIsScribeBusy] = useState(false)
  const pickScribe = (prompt: string): void => {
    if (!scribe) return
    setIsScribeBusy(true)
    // ponytail: what the user types while the AI works is
    // replaced too; compare the text if they complain
    void scribe
      .onPick(prompt, message)
      .then(answer => {
        if (answer !== null) replaceText(answer)
        return answer
      })
      .catch(() => null)
      .finally(() => {
        setIsScribeBusy(false)
      })
  }
  return { isScribeBusy, pickScribe }
}

/**
 * The link dialog: the link being added or edited (null: closed), and what
 * writing it or closing it does to the text and the focus.
 *
 * Used by: useFormatting.
 */
function useLinkDialog(
  input: { readonly current: FieldHandle | null },
  text: string,
  changeText: (next: string, caret: number) => void
): {
  link: LinkTarget | null
  setLink: (link: LinkTarget | null) => void
  closeLink: () => void
  submitLink: (label: string, url: string) => void
} {
  const [link, setLink] = useState<LinkTarget | null>(null)

  const closeLink = (): void => {
    setLink(null)
    requestAnimationFrame(() => {
      input.current?.focus()
    })
  }

  const submitLink = (label: string, url: string): void => {
    const element = input.current
    if (!link || !element) return
    const change = linkChange(link, label, url)
    changeText(
      text.slice(0, change.from) + change.insert + text.slice(change.to),
      change.selection[1]
    )
    setLink(null)
    requestAnimationFrame(() => {
      element.focus()
      element.setSelectionRange(...change.selection)
    })
  }
  return { link, setLink, closeLink, submitLink }
}

/**
 * The state of the formatting toolbar and the Scribe in it, and what a
 * format does to the text. `changeText` and `openCard` write it; `onFormat`
 * hears each format applied; `scribe.onPick` answers the text that replaces
 * the message (`replaceText`), if any.
 */
export function useFormatting({
  layout = 'new',
  onFormat,
  scribe,
  text,
  message,
  input,
  changeText,
  openCard,
  replaceText
}: {
  layout?: ComposerLayout
  onFormat?: (format: TextFormat, input: 'pointer' | 'keyboard') => void
  scribe?: { onPick: (prompt: string, text: string) => Promise<string | null> }
  text: string
  message: string
  input: { readonly current: FieldHandle | null }
  changeText: (next: string, caret: number) => void
  openCard: (from: number, to: number, code: string) => void
  replaceText: (next: string) => void
}): Formatting {
  const id = useId()
  // Only one tool is unfolded at a time: opening one folds the other
  const [tool, setTool] = useState<'scribe' | 'formats' | null>(null)
  const toggleTool = (chosen: 'scribe' | 'formats'): void => {
    setTool(tool === chosen ? null : chosen)
  }
  const { isScribeBusy, pickScribe } = useScribePick(
    scribe,
    message,
    replaceText
  )
  // The toolbar is one tab stop; the arrows move between its buttons
  const [activeFormat, setActiveFormat] = useState(0)

  const { link, setLink, closeLink, submitLink } = useLinkDialog(
    input,
    text,
    changeText
  )

  const format = (chosen: TextFormat, method: 'pointer' | 'keyboard'): void => {
    const element = input.current
    if (!element) return
    if (chosen === 'code_block') {
      const { selectionStart: from, selectionEnd: to } = element
      onFormat?.(chosen, method)
      openCard(from, to, text.slice(from, to))
      return
    }
    if (chosen === 'link') {
      onFormat?.(chosen, method)
      setLink(linkTarget(text, element.selectionStart, element.selectionEnd))
      return
    }
    const change = applyFormat(
      text,
      element.selectionStart,
      element.selectionEnd,
      chosen
    )
    const next =
      text.slice(0, change.from) + change.insert + text.slice(change.to)
    const [from, to] = change.selection
    changeText(next, to)
    onFormat?.(chosen, method)
    requestAnimationFrame(() => {
      element.focus()
      element.setSelectionRange(from, to)
    })
  }

  return {
    id,
    tool,
    isScribeBusy,
    toggleScribe: (): void => {
      toggleTool('scribe')
    },
    toggleFormats: (): void => {
      toggleTool('formats')
    },
    pickScribe,
    shownFormats: layout === 'classic' ? FORMATS : SHOWN_FORMATS,
    activeFormat,
    setActiveFormat,
    format,
    link,
    submitLink,
    closeLink,
    /** A shortcut of the toolbar pressed in the text; true: handled. */
    handleShortcut: (event: KeyboardEvent): boolean => {
      const shortcut = formatOfKey(event, IS_MAC)
      if (!shortcut) return false
      event.preventDefault()
      format(shortcut, 'keyboard')
      return true
    }
  }
}
