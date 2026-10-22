import { useId, useRef, useState, type KeyboardEvent } from 'react'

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

// On one line with the Scribe, the arrow unfolds the others; code and code
// block side by side, as in Slack
const MAIN_FORMATS: ReadonlySet<TextFormat> = new Set([
  'bold',
  'italic',
  'strike',
  'link',
  'bullet_list',
  'code',
  'code_block'
])

export const IS_MAC =
  typeof navigator !== 'undefined' &&
  /Mac|iPhone|iPad/.test(navigator.userAgent)

export interface Formatting {
  id: string
  isOpen: boolean
  toggle: () => void
  isScribeOpen: boolean
  isScribeBusy: boolean
  toggleScribe: () => void
  pickScribe: (prompt: string) => void
  hasAllFormats: boolean
  toggleAllFormats: () => void
  shownFormats: typeof FORMATS
  activeFormat: number
  setActiveFormat: (index: number) => void
  buttons: { current: (HTMLButtonElement | null)[] }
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
 * The state of the formatting toolbar and the Scribe in it, and what a
 * format does to the text. `changeText` and `openCard` write it; `onFormat`
 * hears each format applied; `scribe.onPick` answers the text that replaces
 * the message (`replaceText`), if any.
 */
export function useFormatting({
  onFormat,
  scribe,
  text,
  message,
  input,
  changeText,
  openCard,
  replaceText
}: {
  onFormat?: (format: TextFormat, input: 'pointer' | 'keyboard') => void
  scribe?: { onPick: (prompt: string, text: string) => Promise<string | null> }
  text: string
  message: string
  input: { readonly current: FieldHandle | null }
  changeText: (next: string, caret: number) => void
  openCard: (from: number, to: number, code: string) => void
  replaceText: (next: string) => void
}): Formatting {
  // Folded behind its tab until the user opens it
  const [isOpen, setIsOpen] = useState(false)
  const id = useId()
  // Open, its options in place of the formats, folded away to the left
  const [isScribeOpen, setIsScribeOpen] = useState(false)
  const [isScribeBusy, setIsScribeBusy] = useState(false)
  // The main formats only, until the arrow unfolds them all
  const [hasAllFormats, setHasAllFormats] = useState(false)
  const shownFormats = hasAllFormats
    ? FORMATS
    : FORMATS.filter(({ format: each }) => MAIN_FORMATS.has(each))
  // The toolbar is one tab stop; the arrows move between its buttons
  const [activeFormat, setActiveFormat] = useState(0)
  const buttons = useRef<(HTMLButtonElement | null)[]>([])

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
    isOpen,
    toggle: (): void => {
      setIsOpen(!isOpen)
    },
    isScribeOpen,
    isScribeBusy,
    toggleScribe: (): void => {
      setIsScribeOpen(!isScribeOpen)
    },
    pickScribe: (prompt: string): void => {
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
    },
    hasAllFormats,
    toggleAllFormats: (): void => {
      setHasAllFormats(!hasAllFormats)
      setActiveFormat(0)
    },
    shownFormats,
    activeFormat,
    setActiveFormat,
    buttons,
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
