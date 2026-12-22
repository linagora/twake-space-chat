import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type AriaAttributes,
  type ClipboardEvent,
  type KeyboardEvent,
  type ReactElement
} from 'react'

import { Box, useTheme } from '@linagora/twake-mui'

import { mentionPill } from '@/ds/mentionPill'
import { rem, typedTextSize } from '@/ds/rem'

import { createHistory, inputDirection, keyDirection } from './fieldHistory'
import { FIELD_MAX_VAR } from './fieldMax'

export interface FieldHandle {
  readonly value: string
  readonly selectionStart: number
  readonly selectionEnd: number
  setSelectionRange: (start: number, end: number) => void
  focus: (options?: FocusOptions) => void
}

const escape = (text: string): string =>
  text.replace(/[&<>]/g, char =>
    char === '&' ? '&amp;' : char === '<' ? '&lt;' : '&gt;'
  )

export const INLINE_CODE = /(?<!`)(`[^`\n]*`)(?!`)/

const marked = (text: string, pattern: RegExp | null | undefined): string =>
  pattern
    ? text
        // `split` ignores the `lastIndex` of the global pattern; its one
        // group puts each name at an odd index
        .split(pattern)
        .map((piece, index) =>
          index % 2 === 1
            ? `<span data-mention="${/^[@#]/.test(piece) ? '' : '@'}">${escape(piece)}</span>`
            : escape(piece)
        )
        .join('')
    : escape(text)

export function markdownHtml(
  markdown: string,
  pattern?: RegExp | null
): string {
  const html = markdown
    .split(INLINE_CODE)
    .map((part, index) =>
      index % 2 === 1
        ? `<span data-tick="">\`</span><code>${escape(part.slice(1, -1))}</code><span data-tick="">\`</span>`
        : marked(part, pattern)
    )
    .join('')
  return markdown === '' || markdown.endsWith('\n') ? `${html}<br>` : html
}

const EDITABLE: 'plaintext-only' | 'true' = (() => {
  if (typeof document === 'undefined') return 'true'
  const probe = document.createElement('div')
  try {
    probe.contentEditable = 'plaintext-only'
  } catch {
    return 'true'
  }
  return probe.contentEditable === 'plaintext-only' ? 'plaintext-only' : 'true'
})()

const textOf = (root: HTMLElement): string =>
  root.textContent.replace(/\u00a0/g, ' ')

const textNodes = (root: Node): Text[] => {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  const nodes: Text[] = []
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    nodes.push(node as Text)
  }
  return nodes
}

function offsetOf(root: HTMLElement, node: Node, offset: number): number {
  if (!root.contains(node)) return textOf(root).length
  const range = document.createRange()
  range.selectNodeContents(root)
  range.setEnd(node, offset)
  return range.toString().length
}

function pointAt(root: HTMLElement, offset: number): [Node, number] {
  const nodes = textNodes(root)
  let rest = offset
  for (const [index, node] of nodes.entries()) {
    if (rest < node.length || index === nodes.length - 1) {
      const after = node.nextSibling
      if (rest >= node.length && node.data.endsWith('\n') && after) {
        const parent = after.parentNode ?? root
        return [parent, [...parent.childNodes].indexOf(after)]
      }
      const chip = node.parentElement?.previousElementSibling
      if (rest === 0 && chip?.tagName === 'CODE' && chip.textContent === '') {
        return [chip, 0]
      }
      return [node, Math.min(rest, node.length)]
    }
    rest -= node.length
  }
  return [root, 0]
}

const kept = new WeakMap<HTMLElement, [number, number]>()

function selectionIn(root: HTMLElement): [number, number] {
  const selection = document.getSelection()
  const length = textOf(root).length
  if (!selection?.anchorNode || !root.contains(selection.anchorNode)) {
    const [start, end] = kept.get(root) ?? [length, length]
    return [Math.min(start, length), Math.min(end, length)]
  }
  const anchor = offsetOf(root, selection.anchorNode, selection.anchorOffset)
  const focus = selection.focusNode
    ? offsetOf(root, selection.focusNode, selection.focusOffset)
    : anchor
  const range: [number, number] = [
    Math.min(anchor, focus),
    Math.max(anchor, focus)
  ]
  kept.set(root, range)
  return range
}

function select(root: HTMLElement, start: number, end: number): void {
  kept.set(root, [start, end])
  const selection = document.getSelection()
  if (!selection) return
  const [startNode, startOffset] = pointAt(root, start)
  const [endNode, endOffset] = pointAt(root, end)
  selection.setBaseAndExtent(startNode, startOffset, endNode, endOffset)
}

export const FIELD_MAX_HEIGHT = `var(${FIELD_MAX_VAR}, 60dvh)`

export const fieldMaxHeight = (shape: FieldShape): string =>
  shape === 'pill' ? `min(180px, ${FIELD_MAX_HEIGHT})` : FIELD_MAX_HEIGHT

export type FieldShape = 'tools' | 'row' | 'pill'

const PADDING: Record<FieldShape, Record<string, string | number>> = {
  tools: { pt: '10px', pb: '6px', minHeight: 36 },
  row: { py: '8px', minHeight: 36 },
  pill: { py: '12px', minHeight: 44 }
}

export const fieldPadding = (
  shape: FieldShape
): Record<string, string | number> => PADDING[shape]

export function MarkdownField({
  value,
  placeholder,
  disabled = false,
  inputRef,
  onChange,
  onSelect,
  onKeyDown,
  onPaste,
  onFocus,
  isHidden = false,
  shape = 'tools',
  mentionPattern,
  aria,
  testId
}: {
  value: string
  placeholder?: string
  disabled?: boolean
  inputRef: (handle: FieldHandle | null) => void
  onChange: (value: string, caret: number) => void
  onSelect?: (caret: number) => void
  onKeyDown?: (event: KeyboardEvent<HTMLDivElement>) => void
  onPaste?: (event: ClipboardEvent<HTMLDivElement>) => void
  onFocus?: () => void
  isHidden?: boolean
  shape?: FieldShape
  mentionPattern?: RegExp | null
  aria: AriaAttributes & { 'aria-label': string }
  testId: string
}): ReactElement {
  const theme = useTheme()
  const ref = useRef<HTMLDivElement>(null)
  const composing = useRef(false)
  const [isComposingText, setIsComposingText] = useState(false)
  const onSelectRef = useRef(onSelect)
  onSelectRef.current = onSelect
  const moveRef = useRef<(delta: 1 | -1) => void>(() => undefined)
  const [history] = useState(() => createHistory(value))
  const reported = useRef<string | null>(null)

  const render = (
    markdown: string,
    caret: number | null,
    pattern: RegExp | null | undefined
  ): void => {
    const root = ref.current
    if (!root) return
    const html = markdownHtml(markdown, pattern)
    if (root.innerHTML !== html) {
      root.innerHTML = html
      if (caret !== null) select(root, caret, caret)
    }
  }

  useLayoutEffect(() => {
    const root = ref.current
    if (!root || composing.current) return
    const hasFocus = document.activeElement === root
    const before = hasFocus ? selectionIn(root) : undefined
    const answered = reported.current !== null && reported.current !== value
    reported.current = null
    render(value, hasFocus ? selectionIn(root)[0] : null, mentionPattern)
    if (value === '' || answered) history.reset(value)
    // A text the parent changed is a step of undo; one we reported is known
    else
      history.push(
        {
          text: value,
          selection: hasFocus ? selectionIn(root) : [value.length, value.length]
        },
        before
      )
    // A name picked or erased marks the text again
  }, [value, mentionPattern, history])

  useEffect(() => {
    const root = ref.current
    if (!root) return
    const handle: FieldHandle = {
      get value() {
        return textOf(root)
      },
      get selectionStart() {
        return selectionIn(root)[0]
      },
      get selectionEnd() {
        return selectionIn(root)[1]
      },
      setSelectionRange: (start, end) => {
        select(root, start, end)
      },
      focus: options => {
        const [start, end] = selectionIn(root)
        root.focus(options)
        select(root, start, end)
      }
    }
    inputRef(handle)
    const report = (): void => {
      if (document.activeElement === root)
        onSelectRef.current?.(selectionIn(root)[0])
    }
    document.addEventListener('selectionchange', report)
    const onMenu = (event: Event): void => {
      const direction = inputDirection((event as InputEvent).inputType)
      if (direction === 0) return
      event.preventDefault()
      moveRef.current(direction)
    }
    root.addEventListener('beforeinput', onMenu)
    return () => {
      root.removeEventListener('beforeinput', onMenu)
      document.removeEventListener('selectionchange', report)
      inputRef(null)
    }
  }, [])

  const report = (next: string, caret: number): void => {
    reported.current = next
    setTimeout(() => {
      reported.current = null
    }, 0)
    onChange(next, caret)
  }

  const insert = (inserted: string): void => {
    const root = ref.current
    if (!root) return
    const [start, end] = selectionIn(root)
    const current = textOf(root)
    const next = current.slice(0, start) + inserted + current.slice(end)
    const caret = start + inserted.length
    root.innerHTML = markdownHtml(next, mentionPattern)
    select(root, caret, caret)
    history.push({ text: next, selection: [caret, caret] }, [start, end])
    report(next, caret)
  }

  const move = (delta: 1 | -1): void => {
    const root = ref.current
    const step = root && history.move(delta)
    if (!root || !step) return
    root.innerHTML = markdownHtml(step.text, mentionPattern)
    select(root, step.selection[0], step.selection[1])
    report(step.text, step.selection[1])
  }
  moveRef.current = move

  const read = (): void => {
    const root = ref.current
    if (!root || composing.current) return
    const next = textOf(root)
    const [caret] = selectionIn(root)
    render(next, caret, mentionPattern)
    history.push({ text: next, selection: [caret, caret] }, undefined, true)
    report(next, caret)
  }

  return (
    <Box
      ref={ref}
      role="textbox"
      dir="auto"
      aria-multiline
      enterKeyHint="send"
      aria-disabled={disabled || undefined}
      aria-placeholder={placeholder}
      {...aria}
      data-testid={testId}
      data-placeholder={placeholder}
      data-empty={(value === '' && !isComposingText) || undefined}
      contentEditable={disabled ? 'false' : EDITABLE}
      suppressContentEditableWarning
      tabIndex={disabled ? -1 : 0}
      onBeforeInput={event => {
        const { inputType = '', data } =
          event.nativeEvent as Partial<InputEvent>
        if (
          inputType === 'insertParagraph' ||
          inputType === 'insertLineBreak'
        ) {
          event.preventDefault()
          insert('\n')
        } else if (data?.includes('\n')) {
          event.preventDefault()
          insert(data.replace(/\r\n?/g, '\n'))
        } else if (
          inputType.startsWith('format') ||
          inputType === 'insertFromDrop'
        ) {
          event.preventDefault()
        }
      }}
      onInput={event => {
        if (composing.current)
          setIsComposingText(textOf(event.currentTarget) !== '')
        read()
      }}
      onCompositionStart={() => {
        composing.current = true
      }}
      onCompositionEnd={() => {
        composing.current = false
        setIsComposingText(false)
        read()
      }}
      onPaste={event => {
        onPaste?.(event)
        if (event.defaultPrevented) return
        event.preventDefault()
        insert(
          event.clipboardData.getData('text/plain').replace(/\r\n?/g, '\n')
        )
      }}
      onKeyDown={event => {
        const direction = composing.current ? 0 : keyDirection(event)
        if (direction === 0) return onKeyDown?.(event)
        event.preventDefault()
        move(direction)
      }}
      onFocus={onFocus}
      onBlur={() => {
        if (!composing.current) return
        composing.current = false
        setIsComposingText(false)
        read()
      }}
      sx={{
        outline: 'none',
        position: 'relative',
        whiteSpace: 'pre-wrap',
        overflowWrap: 'anywhere',
        overflowY: 'auto',
        cursor: 'text',
        px: 1,
        maxHeight: fieldMaxHeight(shape),
        '&[data-empty]::before': {
          content: 'attr(data-placeholder)',
          color: 'text.secondary',
          pointerEvents: 'none',
          position: 'absolute',
          top: 0,
          bottom: 0,
          left: 0,
          right: 0,
          padding: 'inherit',
          boxSizing: 'border-box',
          display: 'flex',
          alignItems: 'center'
        },
        '&[aria-disabled]': { color: 'text.disabled', cursor: 'default' },
        '& [data-tick]': { fontSize: 0, lineHeight: 0 },
        '& [data-mention]': mentionPill(theme),
        '& code': {
          fontFamily:
            'ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace',
          fontSize: '0.8em',
          lineHeight: 1,
          fontWeight: 400,
          color: theme.vars.palette.warning.main,
          backgroundColor: theme.alpha(theme.vars.palette.warning.main, 0.12),
          border: 1,
          borderColor: theme.alpha(theme.vars.palette.warning.main, 0.4),
          borderRadius: '4px',
          px: '3px',
          py: '1px',
          '&:empty': { px: '0.6ch' },
          '&:empty::before': { content: '"\\200b"' }
        },
        typography: 'body1',
        ...typedTextSize(15),
        lineHeight: rem(20),
        ...fieldPadding(shape),
        ...(isHidden && { display: 'none' })
      }}
    />
  )
}
