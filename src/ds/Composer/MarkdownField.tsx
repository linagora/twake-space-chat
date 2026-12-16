// Local design system: the text of the composer as Slack draws it, inline
// code in a chip without its backticks (D332, updates D35). The Markdown
// stays the model: the backticks are in the page, at a size of zero, so that
// an offset in the text is an offset in the Markdown.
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

/** What the composer reads and moves in a field: a textarea, or this one. */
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

// One backtick on each side, not a fence; the code on one line. Empty, it
// is the chip the code button opens, the caret inside
export const INLINE_CODE = /(?<!`)(`[^`\n]*`)(?!`)/

/** Text, each name of the pattern marked as it will be sent: a link. */
const marked = (text: string, pattern: RegExp | null | undefined): string =>
  pattern
    ? text
        // `split` ignores the `lastIndex` of the global pattern; its one
        // group puts each name at an odd index
        .split(pattern)
        .map((piece, index) =>
          index % 2 === 1
            ? // « @ » before a name is drawn by CSS (mentionPill.ts), never
              // doubled on a piece that starts with « @ » or « # »
              `<span data-mention="${/^[@#]/.test(piece) ? '' : '@'}">${escape(piece)}</span>`
            : escape(piece)
        )
        .join('')
    : escape(text)

/**
 * The HTML of the Markdown: the same characters, inline code in a chip, the
 * names of `pattern` (the mentions picked) marked outside the code.
 */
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
  // A last empty line shows only with a break after it
  return markdown === '' || markdown.endsWith('\n') ? `${html}<br>` : html
}

// Plain text only where the browser knows it (Firefox since 136); else
// the events below keep what it would format out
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

/** The offset in the text of a point of the page; the end when outside. */
function offsetOf(root: HTMLElement, node: Node, offset: number): number {
  if (!root.contains(node)) return textOf(root).length
  const range = document.createRange()
  range.selectNodeContents(root)
  range.setEnd(node, offset)
  return range.toString().length
}

/**
 * The point of the page at an offset of the text. Between two nodes it is
 * the start of the next one: after a closing backtick the caret is out of
 * the chip, after an opening one it is in it, as in Slack.
 */
function pointAt(root: HTMLElement, offset: number): [Node, number] {
  const nodes = textNodes(root)
  let rest = offset
  for (const [index, node] of nodes.entries()) {
    if (rest < node.length || index === nodes.length - 1) {
      // After a last new line, the caret goes before the break that shows
      // that line: at the end of the text, Chrome writes before the new line
      const after = node.nextSibling
      if (rest >= node.length && node.data.endsWith('\n') && after) {
        const parent = after.parentNode ?? root
        return [parent, [...parent.childNodes].indexOf(after)]
      }
      // An empty chip has no text: the caret goes in it, not in the tick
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

// The last selection of each field: as a textarea, it keeps it while the
// focus is elsewhere (a dialog) and finds it again on focus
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

// tools: one line of 20 px, 10 px above, 6 below; with the 2 px of the row, 8 px to the tools
// row (collapsed phone): the text alone in the row, 8 px on both sides, centred
// pill (Compact): 12 px above and below, a line plus them is the 44 px inside the 46 px pill
/**
 * The field grows with the text up to 60% of the window, then scrolls (see DECISION.md, the message field cap);
 * a container shorter than the window (the thread window) sets a lower cap.
 */
export const FIELD_MAX_HEIGHT = `var(${FIELD_MAX_VAR}, 60dvh)`

/** The pill of Compact grows to about 180 px (the designers), then scrolls. */
export const fieldMaxHeight = (shape: FieldShape): string =>
  shape === 'pill' ? `min(180px, ${FIELD_MAX_HEIGHT})` : FIELD_MAX_HEIGHT

/** Where the field stands: over a row of tools, alone in a row, or in the pill. */
export type FieldShape = 'tools' | 'row' | 'pill'

const PADDING: Record<FieldShape, Record<string, string | number>> = {
  tools: { pt: '10px', pb: '6px', minHeight: 36 },
  row: { py: '8px', minHeight: 36 },
  pill: { py: '12px', minHeight: 44 }
}

export const fieldPadding = (
  shape: FieldShape
): Record<string, string | number> => PADDING[shape]

/**
 * A field of plain Markdown text, inline code drawn as a chip. `onChange`
 * hears each change with the caret after it; `onSelect` each move of the
 * caret. The text the browser types is read back from the page; what it
 * would format (⌘B of the browser, a paste of HTML) never reaches it.
 *
 * ponytail: writing the page again after a change of the chips (or a
 * paste, a new line) empties the undo of the browser, so the field keeps
 * its own history (`fieldHistory`): whole texts, no diff, 200 steps at most.
 * It answers ⌘Z, Ctrl+Z, ⇧⌘Z, Ctrl+Y, and listens to the native beforeinput
 * of the Undo menu of the browser;
 * upgrade to diffs only if a very long draft makes it heavy
 */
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
  /** Called first; a default prevented keeps the text as it is. */
  onPaste?: (event: ClipboardEvent<HTMLDivElement>) => void
  onFocus?: () => void
  /** Kept in the page but not shown (an empty line beside a card). */
  isHidden?: boolean
  /** Where it stands, which sets its room above and below. */
  shape?: FieldShape
  /** The names to mark as mentions (global, one group); absent: none. */
  mentionPattern?: RegExp | null
  aria: AriaAttributes & { 'aria-label': string }
  testId: string
}): ReactElement {
  const theme = useTheme()
  const ref = useRef<HTMLDivElement>(null)
  const composing = useRef(false)
  // A composition (a dead key, an IME) shows text the parent does not hear
  // of before it ends: the placeholder goes at its first character
  const [isComposingText, setIsComposingText] = useState(false)
  const onSelectRef = useRef(onSelect)
  onSelectRef.current = onSelect
  const moveRef = useRef<(delta: 1 | -1) => void>(() => undefined)
  const [history] = useState(() => createHistory(value))
  // The text we last reported to the parent, until it answers by a value
  const reported = useRef<string | null>(null)

  // The page follows the text: written again only where it differs
  // The pattern as an argument: the effect below lists it, not this function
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
    // Read before the page is written again: it is the selection the change
    // (a paste of a link, a clear after a send) replaces
    const before = hasFocus ? selectionIn(root) : undefined
    // The parent answered our onChange by another text (a code card made of
    // it): the history starts again from that text, as the one before it
    // would bring back what the parent has already turned into a card
    const answered = reported.current !== null && reported.current !== value
    reported.current = null
    render(value, hasFocus ? selectionIn(root)[0] : null, mentionPattern)
    // A clear by the parent (after a send) starts the history again; a key
    // that cleared the field went through read(), so its undo stays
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
      // Read while it is inside, which also keeps it
      if (document.activeElement === root)
        onSelectRef.current?.(selectionIn(root)[0])
    }
    document.addEventListener('selectionchange', report)
    // The Undo of the browser menu: React's onBeforeInput does not get the
    // native beforeinput, so listen to it; `move` is read from a ref, as this
    // effect runs once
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
  }, []) // on mount only: the handle reads the page

  // Tell the parent; if it does not render again, the report is forgotten
  const report = (next: string, caret: number): void => {
    reported.current = next
    setTimeout(() => {
      reported.current = null
    }, 0)
    onChange(next, caret)
  }

  // A text of our own in place of the selection: a paste, a new line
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

  // Back or forth one step, with the selection that step had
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
      // Arabic typed here runs right to left, caret and selection with it
      dir="auto"
      aria-multiline
      // Enter sends here, on a touch keyboard too: its key says so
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
        // React may hand a textInput or keypress here, without inputType
        const { inputType = '', data } =
          event.nativeEvent as Partial<InputEvent>
        if (
          inputType === 'insertParagraph' ||
          inputType === 'insertLineBreak'
        ) {
          event.preventDefault()
          insert('\n')
        } else if (data?.includes('\n')) {
          // Several lines at once: the browser would make paragraphs of them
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
        // Batched with the onChange of read: no frame without either
        setIsComposingText(false)
        read()
      }}
      onPaste={event => {
        onPaste?.(event)
        if (event.defaultPrevented) return
        // Plain text only, whatever the page it comes from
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
        // A browser may drop compositionend when the focus leaves mid-way:
        // end the composition here so the placeholder can come back
        if (!composing.current) return
        composing.current = false
        setIsComposingText(false)
        read()
      }}
      sx={{
        outline: 'none',
        // The placeholder is centred on this line, not on the whole field
        // with its formatting toolbar or reply above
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
          // On the line of the text, whatever the padding: it takes the
          // padding of the field, so it sits where the caret does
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
        // Without a line height of zero too, the 24 px of the field would
        // make the line with a chip 6 px taller than the others
        '& [data-tick]': { fontSize: 0, lineHeight: 0 },
        // A mention as the pill it will be in the bubble
        '& [data-mention]': mentionPill(theme),
        '& code': {
          fontFamily:
            'ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace',
          fontSize: '0.8em',
          // Its own line box stays inside the 24 px of the line, whatever the
          // metrics of the monospace font found (Liberation Mono on Linux
          // made it 2 px taller)
          lineHeight: 1,
          fontWeight: 400,
          // An orange block, as in Slack, seen even empty
          color: theme.vars.palette.warning.main,
          backgroundColor: theme.alpha(theme.vars.palette.warning.main, 0.12),
          border: 1,
          borderColor: theme.alpha(theme.vars.palette.warning.main, 0.4),
          borderRadius: '4px',
          px: '3px',
          py: '1px',
          '&:empty': { px: '0.6ch' },
          // A space of no width gives the empty block the height of a line
          '&:empty::before': { content: '"\\200b"' }
        },
        // The text of a bubble, 15 px on 20 px: what is typed looks as it
        // will be sent (Clément, 2026-10-28; was the 17 px medium of Figma),
        // with a mouse; 16 px on a touch screen, which iOS would zoom (D635)
        typography: 'body1',
        ...typedTextSize(15),
        lineHeight: rem(20),
        ...fieldPadding(shape),
        ...(isHidden && { display: 'none' })
      }}
    />
  )
}
