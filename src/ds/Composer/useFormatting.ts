import { useId, useState, type KeyboardEvent } from 'react'

import { IS_MAC } from '../platform'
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

const SHOWN_FORMATS = FORMATS.filter(
  ({ format }) => format !== 'bullet_list' && format !== 'ordered_list'
)

export interface Formatting {
  id: string
  tool: 'scribe' | 'formats' | null
  isScribeBusy: boolean
  toggleScribe: () => void
  toggleFormats: () => void
  closeTool: () => void
  pickScribe: (prompt: string) => void
  shownFormats: typeof FORMATS
  activeFormat: number
  setActiveFormat: (index: number) => void
  format: (
    format: TextFormat,
    method: 'pointer' | 'keyboard',
    typed?: { from: number; to: number }
  ) => void
  handleShortcut: (event: KeyboardEvent) => boolean
  link: LinkTarget | null
  submitLink: (label: string, url: string) => void
  closeLink: () => void
}

function formatRange(
  element: FieldHandle,
  text: string,
  typed: { from: number; to: number } | undefined
): { from: number; end: number; to: number; source: string } {
  if (!typed) {
    const { selectionStart: from, selectionEnd: to } = element
    return { from, end: to, to, source: text }
  }
  return {
    from: typed.from,
    end: typed.from,
    to: typed.to,
    source: text.slice(0, typed.from) + text.slice(typed.to)
  }
}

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
  const id = useId()
  const [tool, setTool] = useState<'scribe' | 'formats' | null>(null)
  const toggleTool = (chosen: 'scribe' | 'formats'): void => {
    setTool(tool === chosen ? null : chosen)
  }
  const { isScribeBusy, pickScribe } = useScribePick(
    scribe,
    message,
    replaceText
  )
  const [activeFormat, setActiveFormat] = useState(0)

  const { link, setLink, closeLink, submitLink } = useLinkDialog(
    input,
    text,
    changeText
  )

  const format: Formatting['format'] = (chosen, method, typed) => {
    const element = input.current
    if (!element) return
    const {
      from,
      end,
      to: replaced,
      source
    } = formatRange(element, text, typed)
    if (chosen === 'code_block') {
      onFormat?.(chosen, method)
      openCard(from, replaced, source.slice(from, end))
      return
    }
    if (chosen === 'link') {
      onFormat?.(chosen, method)
      setLink(linkTarget(text, element.selectionStart, element.selectionEnd))
      return
    }
    const change = applyFormat(source, from, end, chosen)
    const next =
      source.slice(0, change.from) + change.insert + source.slice(change.to)
    const [selectFrom, selectTo] = change.selection
    changeText(next, selectTo)
    onFormat?.(chosen, method)
    requestAnimationFrame(() => {
      element.focus()
      element.setSelectionRange(selectFrom, selectTo)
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
    closeTool: (): void => {
      setTool(null)
    },
    pickScribe,
    shownFormats: SHOWN_FORMATS,
    activeFormat,
    setActiveFormat,
    format,
    link,
    submitLink,
    closeLink,
    handleShortcut: (event: KeyboardEvent): boolean => {
      const shortcut = formatOfKey(event, IS_MAC)
      if (!shortcut) return false
      event.preventDefault()
      format(shortcut, 'keyboard')
      return true
    }
  }
}
