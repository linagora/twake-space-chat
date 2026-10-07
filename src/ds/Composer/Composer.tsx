// Local design system: the message composer, as in the mockups: a pill with
// « + » (attach) on the left and a round send button beside it. Candidate
// for twake-ui.
import {
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactElement,
  type ReactNode,
  type SyntheticEvent
} from 'react'

import { Cross, Drive, Icon, Laptop, Send } from '@linagora/twake-icons'
import {
  Box,
  IconButton,
  InputBase,
  ListItemIcon,
  Menu,
  MenuItem,
  Paper,
  Popover,
  Tooltip,
  useTheme
} from '@linagora/twake-mui'

import { findCommandQuery } from '@/domain/botCommand'
import { findEmojiQuery } from '@/domain/emojiShortcode'
import { type ScribePrompt } from '@/domain/scribe'
import { IconAction } from '@/ds/IconAction/IconAction'

import { ScribeBar, type ScribeBarProps } from './ScribeBar'
import {
  applyFormat,
  FORMATS,
  formatOfKey,
  type FormatShortcut,
  type TextFormat
} from './applyFormat'
import { findMentionQuery } from './findMentionQuery'
import { FORMAT_ICONS } from './formatIcons'
import { isInCodeBlock } from './isInCodeBlock'
import {
  closeCodeBlock,
  openCodeBlock,
  parseSegments,
  serializeSegments,
  type Segment
} from './segments'
import { EmojiPicker, type EmojiCategory } from '../EmojiPicker/EmojiPicker'
import { Highlight } from '../Highlight/Highlight'
import { KEY_STEPS } from '../MessageToolbar/MessageToolbar'
import { TypingIndicator } from '../TypingIndicator/TypingIndicator'
import { AddCircle, ExpandMore, Gif, Mic, Poll, Smiley } from '../icons'
import { arriving, EASE_OUT } from '../motion'
import { wallpaper } from '../wallpaper'

/** What the next message does besides being sent: answer, or correct. */
export interface ComposerContext {
  /** « Replying to Pierre », « Editing ». */
  title: string
  text: string
  cancelLabel: string
  onCancel: () => void
}

/** A person offered after « @ ». */
export interface ComposerSuggestion {
  id: string
  /** Inserted in the text. */
  label: string
  /** Shown under the label: the user id. */
  detail?: string
  avatar?: ReactNode
  /** Inserted in place of the label, without a space after (an emoji). */
  insert?: string
}

export interface ComposerProps {
  placeholder: string
  attachLabel: string
  /** The file of the computer, in the menu of the « + »: « Add from this computer ». */
  computerLabel?: string
  sendLabel: string
  disabled?: boolean
  context?: ComposerContext | null
  /** The text to start from; remount the composer (`key`) to apply another. */
  initialText?: string
  /** `picked`: the suggestions chosen while writing this text. */
  onSend: (text: string, picked: readonly ComposerSuggestion[]) => void
  /** The people offered after « @ »; absent: no completion. */
  suggest?: (query: string) => readonly ComposerSuggestion[]
  /** Names the list of suggestions for screen readers. */
  suggestionsLabel?: string
  /**
   * The commands of the bots of the room, offered when the text starts with
   * « / » (`label` is the command, `detail` what it does); absent: none.
   */
  suggestCommands?: (query: string) => readonly ComposerSuggestion[]
  commandsLabel?: string
  /**
   * The emojis offered after « : » and a letter (« :sm »), outside code;
   * `insert` is the emoji; absent: none.
   */
  suggestEmojis?: (query: string) => readonly ComposerSuggestion[]
  emojisLabel?: string
  /**
   * A suggestion to insert from outside (« Mention » on a profile): each new
   * `id` inserts it at the caret, as if picked after « @ ».
   */
  insertion?: { id: number; suggestion: ComposerSuggestion } | null
  /**
   * Each new value (the room) puts the caret in the text, as in Slack, when
   * the room was opened with a mouse; a keyboard user stays on the title,
   * and on a touch screen the keyboard stays down.
   */
  focusKey?: string
  /** Each change of the text, as typed (for « is typing »). */
  onTextChange?: (text: string) => void
  /**
   * ↑ in an empty composer, as in Slack: corrects the last message of the
   * user. Returns false when there is none (the key then does nothing).
   */
  onEditLast?: () => boolean
  /**
   * A file of the computer. With Drive or a poll, the « + » opens a menu of
   * them; alone, it picks the file at once. None of them: no « + ».
   */
  onAttach?: (file: File) => void
  /** Files of Twake Drive, in the menu of the « + » (D36); absent: none. */
  drive?: { label: string; onClick: () => void }
  /** A poll, in the menu of the « + » (D54); absent: none. */
  poll?: { label: string; onClick: () => void }
  /** A GIF, beside the « + » (D63); absent: no button. */
  gif?: { label: string; onClick: () => void }
  /**
   * Records a voice message (D54): the microphone takes the place of Send
   * while the text is empty. `disabledReason`: why it cannot record here.
   */
  voice?: {
    label: string
    disabledReason?: string | null
    onClick: () => void
  }
  /** An emoji button in the pill that inserts at the caret; absent: none. */
  emoji?: {
    buttonLabel: string
    pickerLabel: string
    categories: readonly EmojiCategory[]
    labelFor: (emoji: string) => string
  }
  /** « Pierre is typing… » on the top edge of the field; null: nobody. */
  typing?: string | null
  /**
   * The formatting toolbar over the text, as in Slack (bold, lists, code
   * blocks…), folded behind a tab at the top left of the field until the
   * user opens it; absent: none. The Markdown it writes is sent as HTML.
   */
  formatting?: {
    /** Names the toolbar: « Formatting ». */
    label: string
    labelFor: (format: TextFormat) => string
    /** The arrow that unfolds the formats beyond the main ones. */
    moreLabel: string
    /** Each format applied, by a button or a shortcut. */
    onFormat?: (format: TextFormat, input: 'pointer' | 'keyboard') => void
    /** Names the field of a code block: « Code ». */
    codeLabel: string
    /** Its × that turns it back into text. */
    removeCodeLabel: string
  }
  /**
   * The Scribe of Twake Assistant at the left of the formatting toolbar
   * (D53): its options take the place of the formats; the answer of
   * `onPick`, if any, takes the place of the text. Absent: none.
   */
  scribe?: Omit<
    ScribeBarProps,
    'isOpen' | 'onToggle' | 'disabled' | 'isBusy' | 'onPick'
  > & {
    onPick: (prompt: ScribePrompt, text: string) => Promise<string | null>
  }
}

// On one line with the Scribe, the arrow unfolds the others
const MAIN_FORMATS: ReadonlySet<TextFormat> = new Set([
  'bold',
  'italic',
  'strike',
  'link',
  'bullet_list',
  'code'
])

const IS_MAC =
  typeof navigator !== 'undefined' &&
  /Mac|iPhone|iPad/.test(navigator.userAgent)

const keyName = (code: string): string => code.replace(/^(Key|Digit)/, '')

/** « ⌘ ⌥ ⇧ C » on a Mac, « Ctrl Alt Shift C » elsewhere. */
function shortcutKeys({ code, shift, alt }: FormatShortcut): string[] {
  return [
    IS_MAC ? '⌘' : 'Ctrl',
    ...(alt ? [IS_MAC ? '⌥' : 'Alt'] : []),
    ...(shift ? [IS_MAC ? '⇧' : 'Shift'] : []),
    keyName(code)
  ]
}

/** As `aria-keyshortcuts` wants it: « Meta+Alt+Shift+C ». */
const ariaShortcut = ({ code, shift, alt }: FormatShortcut): string =>
  [
    IS_MAC ? 'Meta' : 'Control',
    ...(alt ? ['Alt'] : []),
    ...(shift ? ['Shift'] : []),
    keyName(code)
  ].join('+')

export function Composer({
  placeholder,
  attachLabel,
  computerLabel,
  sendLabel,
  disabled = false,
  context,
  initialText = '',
  onSend,
  suggest,
  suggestionsLabel,
  suggestCommands,
  commandsLabel,
  suggestEmojis,
  emojisLabel,
  onTextChange,
  onEditLast,
  insertion,
  onAttach,
  drive,
  poll,
  gif,
  voice,
  emoji,
  formatting,
  typing = null,
  scribe,
  focusKey
}: ComposerProps): ReactElement {
  const theme = useTheme()
  // CSS variables: the colours follow the light or dark scheme
  const palette = theme.vars.palette
  // With the toolbar, a code block is a card of its own (as in Slack): the
  // message is text and cards; `text` is the text being written in
  const [segments, setSegments] = useState<Segment[]>(() =>
    formatting
      ? parseSegments(initialText)
      : [{ kind: 'text', value: initialText }]
  )
  const [editing, setEditing] = useState(0)
  // The field that has the focus: around a card, an empty text shows only
  // while it is being written in (no blank lines above and below the card)
  const [focused, setFocused] = useState<number | null>(null)
  const text = segments[editing]?.value ?? ''
  const message = serializeSegments(segments)
  const fieldRefs = useRef<(HTMLTextAreaElement | null)[]>([])
  // The field of the text being written
  const input = {
    get current(): HTMLTextAreaElement | null {
      return fieldRefs.current[editing] ?? null
    }
  }
  const focusField = (index: number, from: number, to = from): void => {
    requestAnimationFrame(() => {
      const element = fieldRefs.current[index]
      element?.focus()
      element?.setSelectionRange(from, to)
    })
  }
  const fileInput = useRef<HTMLInputElement>(null)
  const [attachAnchor, setAttachAnchor] = useState<HTMLElement | null>(null)
  const attachMenuId = useId()
  // With another source, the « + » opens a menu; alone, it picks a file
  const hasAttachMenu = Boolean(drive ?? poll)
  // The edge of the field at 3:1 at least (WCAG 1.4.11), as the text fields
  // of the theme; its tab takes the same
  const edge =
    'color-mix(in srgb, var(--twake-palette-text-secondary) 75%, transparent)'
  const canSend = !disabled && message.trim() !== ''
  const roundButton = {
    width: 48,
    height: 48,
    color: palette.common.white,
    backgroundColor: palette.primary.main,
    '&:hover': { backgroundColor: palette.primary.dark },
    '&.Mui-disabled': {
      color: palette.common.white,
      backgroundColor: theme.alpha(palette.primary.main, 0.3)
    }
  }
  const listId = useId()
  const [caret, setCaret] = useState(initialText.length)
  const [picked, setPicked] = useState<ComposerSuggestion[]>([])
  const [active, setActive] = useState(0)
  // Escape closes the list until another « @ » is typed
  const [dismissedAt, setDismissedAt] = useState<number | null>(null)
  // What the caret is in: a « /command » at the start, a « :emoji » outside
  // code or a « @person » anywhere; the list offers one of them
  const command = suggestCommands ? findCommandQuery(text, caret) : null
  const emojiQuery =
    !command && suggestEmojis && !isInCodeBlock(text, caret)
      ? findEmojiQuery(text, caret)
      : null
  const mention =
    !command && !emojiQuery && suggest ? findMentionQuery(text, caret) : null
  const query = command ?? emojiQuery ?? mention
  const kind = command ? 'command' : emojiQuery ? 'emoji' : 'mention'
  const suggestFor = command
    ? suggestCommands
    : emojiQuery
      ? suggestEmojis
      : suggest
  const suggestions =
    query && query.start !== dismissedAt
      ? (suggestFor?.(query.query) ?? [])
      : []
  const listLabel = command
    ? commandsLabel
    : emojiQuery
      ? emojisLabel
      : suggestionsLabel
  const activeIndex = Math.min(active, suggestions.length - 1)

  const changeSegments = (next: Segment[]): void => {
    setSegments(next)
    onTextChange?.(serializeSegments(next))
  }
  const changeText = (next: string, nextCaret: number): void => {
    changeSegments(
      segments.map((segment, index) =>
        index === editing ? { ...segment, value: next } : segment
      )
    )
    setCaret(nextCaret)
    setActive(0)
  }
  // The selection, or the line of « ``` » just typed, becomes a card
  const openCard = (from: number, to: number, code: string): void => {
    changeSegments(openCodeBlock(segments, editing, from, to, code))
    setEditing(editing + 2)
    focusField(editing + 1, code.length)
  }
  const closeCard = (index: number): void => {
    const closed = closeCodeBlock(segments, index)
    changeSegments(closed.segments)
    setEditing(index - 1)
    setCaret(closed.caret)
    focusField(index - 1, closed.caret)
  }
  const [emojiAnchor, setEmojiAnchor] = useState<HTMLElement | null>(null)
  const insertEmoji = (value: string): void => {
    const next = text.slice(0, caret) + value + text.slice(caret)
    const position = caret + value.length
    changeText(next, position)
    setEmojiAnchor(null)
    requestAnimationFrame(() => {
      input.current?.focus()
      input.current?.setSelectionRange(position, position)
    })
  }
  const insertionId = insertion?.id
  useEffect(() => {
    if (!insertion) return
    const inserted = `${insertion.suggestion.label} `
    setSegments(current =>
      current.map((segment, index) => {
        if (index !== editing) return segment
        const at = Math.min(caret, segment.value.length)
        return {
          ...segment,
          value: segment.value.slice(0, at) + inserted + segment.value.slice(at)
        }
      })
    )
    setPicked(current => [...current, insertion.suggestion])
    input.current?.focus()
    // Only a new insertion, not a new caret, inserts again
  }, [insertionId])

  // Folded behind its tab until the user opens it
  const [isFormattingOpen, setIsFormattingOpen] = useState(false)
  const formattingId = useId()
  // Open, its options in place of the formats, folded away to the left
  const [isScribeOpen, setIsScribeOpen] = useState(false)
  const [isScribeBusy, setIsScribeBusy] = useState(false)
  // The answer of the scribe in place of the whole message
  const replaceText = (next: string): void => {
    const replaced: Segment[] = formatting
      ? parseSegments(next.trim())
      : [{ kind: 'text', value: next.trim() }]
    const last = replaced.length - 1
    const end = replaced[last]?.value.length ?? 0
    changeSegments(replaced)
    setEditing(last)
    setCaret(end)
    focusField(last, end)
  }

  // The main formats only, until the arrow unfolds them all
  const [hasAllFormats, setHasAllFormats] = useState(false)
  const shownFormats = hasAllFormats
    ? FORMATS
    : FORMATS.filter(({ format: each }) => MAIN_FORMATS.has(each))
  // The toolbar is one tab stop; the arrows move between its buttons
  const [activeFormat, setActiveFormat] = useState(0)
  const formatButtons = useRef<(HTMLButtonElement | null)[]>([])
  const format = (chosen: TextFormat, method: 'pointer' | 'keyboard'): void => {
    const element = input.current
    if (!element) return
    if (chosen === 'code_block') {
      const { selectionStart: from, selectionEnd: to } = element
      formatting?.onFormat?.(chosen, method)
      openCard(from, to, text.slice(from, to))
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
    formatting?.onFormat?.(chosen, method)
    requestAnimationFrame(() => {
      element.focus()
      element.setSelectionRange(from, to)
    })
  }

  const pick = (suggestion: ComposerSuggestion): void => {
    if (!query) return
    // A command keeps its « / »: the text shows what the bot gets
    const inserted =
      suggestion.insert ?? `${command ? '/' : ''}${suggestion.label} `
    const next = text.slice(0, query.start) + inserted + text.slice(caret)
    const position = query.start + inserted.length
    changeText(next, position)
    if (mention) setPicked(current => [...current, suggestion])
    requestAnimationFrame(() => {
      input.current?.focus()
      input.current?.setSelectionRange(position, position)
    })
  }

  useEffect(() => {
    if (focusKey === undefined) return
    if (!window.matchMedia('(pointer: fine)').matches) return
    // A keyboard user stays on the title the pane just focused (its focus
    // shows only after a key): from there they read the conversation
    if (document.activeElement?.matches(':focus-visible')) return
    input.current?.focus({ preventScroll: true })
  }, [focusKey])

  // Choosing to answer or to correct a message moves the focus here
  const contextText = context?.text
  useEffect(() => {
    if (contextText === undefined) return
    const element = input.current
    element?.focus()
    element?.setSelectionRange(element.value.length, element.value.length)
  }, [contextText])

  const send = (): void => {
    if (!canSend) return
    onSend(message, picked)
    setSegments([{ kind: 'text', value: '' }])
    setEditing(0)
    setPicked([])
    setCaret(0)
  }
  const handleKey = (event: KeyboardEvent): void => {
    const shortcut = formatting ? formatOfKey(event, IS_MAC) : null
    if (shortcut) {
      event.preventDefault()
      format(shortcut, 'keyboard')
      return
    }
    const chosen = suggestions[activeIndex]
    if (chosen && query) {
      const count = suggestions.length
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault()
        setActive(
          (activeIndex + (event.key === 'ArrowDown' ? 1 : count - 1)) % count
        )
        return
      }
      if (event.key === 'Enter' || event.key === 'Tab') {
        event.preventDefault()
        pick(chosen)
        return
      }
      if (event.key === 'Escape') {
        event.preventDefault()
        setDismissedAt(query.start)
        return
      }
    }
    if (
      event.key === 'ArrowUp' &&
      message === '' &&
      !context &&
      onEditLast?.() === true
    ) {
      event.preventDefault()
      return
    }
    // « ``` » alone on its line, then Enter: a code card, as in Slack
    const fence = /(^|\n)```[^\n`]*$/.exec(text.slice(0, caret))
    if (
      formatting &&
      fence &&
      event.key === 'Enter' &&
      !event.shiftKey &&
      (text[caret] ?? '\n') === '\n'
    ) {
      event.preventDefault()
      openCard(fence.index + (fence[1] ?? '').length, caret, '')
      return
    }
    // Shift+Enter makes a new line, and so does Enter inside a ``` block
    if (
      event.key === 'Enter' &&
      !event.shiftKey &&
      !isInCodeBlock(text, caret)
    ) {
      event.preventDefault()
      send()
    }
    if (event.key === 'Escape' && context) {
      event.preventDefault()
      context.onCancel()
    }
  }

  return (
    <Box
      sx={theme => ({ px: 2, py: 1, ...wallpaper(theme) })}
      data-testid="composer"
    >
      {context ? (
        <Box
          data-testid="composer-context"
          sx={{
            // Used many times a day: barely a motion
            ...arriving('translateY(4px)', 125),
            display: 'flex',
            alignItems: 'center',
            gap: 1,
            mb: 1,
            pl: 1.5,
            pr: 0.5,
            py: 0.5,
            borderLeft: 3,
            borderColor: 'primary.main',
            // A card over the wallpaper of the conversation, readable on it
            borderRadius: '0 12px 12px 0',
            backgroundColor: 'background.paper'
          }}
        >
          <Box sx={{ flex: 1, minWidth: 0, typography: 'body2' }}>
            <Box sx={{ fontWeight: 500, color: 'primary.main' }}>
              {context.title}
            </Box>
            <Box
              sx={{
                color: 'text.secondary',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap'
              }}
            >
              {context.text}
            </Box>
          </Box>
          <IconAction
            size="small"
            label={context.cancelLabel}
            onClick={context.onCancel}
          >
            <Icon icon={Cross} />
          </IconAction>
        </Box>
      ) : null}
      <Box sx={{ display: 'flex', alignItems: 'flex-end', gap: 1.5 }}>
        <input
          ref={fileInput}
          type="file"
          hidden
          data-testid="composer-file"
          onChange={event => {
            const file = event.target.files?.[0]
            if (file) onAttach?.(file)
            event.target.value = ''
          }}
        />
        <Box
          sx={{
            position: 'relative',
            flex: 1,
            minWidth: 0,
            display: 'flex',
            flexDirection: 'column',
            border: 1,
            borderColor: edge,
            borderRadius: '12px',
            backgroundColor: 'background.paper'
          }}
        >
          {/* On the edge of the field, behind the tab and after it; over the
              end of the timeline, it lets the clicks through */}
          <Box
            sx={{
              position: 'absolute',
              bottom: '100%',
              left: 0,
              right: 0,
              pointerEvents: 'none'
            }}
          >
            <TypingIndicator
              label={typing}
              sx={{
                left: 12,
                right: 12,
                height: 24,
                py: 0,
                pl: formatting ? '48px' : 1.5,
                pr: 1.5,
                lineHeight: '24px',
                borderRadius: '8px 8px 0 0'
              }}
            />
          </Box>
          {formatting ? (
            // A tab that sticks out of the edge, as on a folder: its arrow
            // unfolds the formats over the text
            <Box
              sx={{
                position: 'absolute',
                bottom: '100%',
                left: 12,
                zIndex: 1,
                // No line box under the button: the tab sits on the edge
                display: 'flex'
              }}
            >
              <IconAction
                size="small"
                label={formatting.label}
                aria-expanded={isFormattingOpen}
                aria-controls={isFormattingOpen ? formattingId : undefined}
                data-testid="composer-formatting-toggle"
                onClick={() => {
                  setIsFormattingOpen(!isFormattingOpen)
                }}
                sx={{
                  width: 40,
                  height: 24,
                  border: 1,
                  borderBottom: 0,
                  borderColor: edge,
                  // Over the rounded corners the theme gives every icon button
                  '&&': { borderRadius: '8px 8px 0 0' },
                  color: 'text.secondary',
                  // Opaque: it hides the edge of the field under it
                  backgroundColor: 'background.paper',
                  '&:hover': {
                    color: 'text.primary',
                    backgroundColor: 'background.paper'
                  },
                  '& svg': {
                    transform: isFormattingOpen ? 'none' : 'rotate(180deg)',
                    transition: `transform 200ms ${EASE_OUT}`
                  }
                }}
              >
                <Icon icon={ExpandMore} size={20} />
              </IconAction>
            </Box>
          ) : null}
          {suggestions.length > 0 ? (
            <Paper
              id={listId}
              role="listbox"
              aria-label={listLabel}
              data-testid={`${kind}-suggestions`}
              elevation={3}
              sx={{
                position: 'absolute',
                bottom: 'calc(100% + 8px)',
                left: 0,
                zIndex: 2,
                minWidth: 280,
                maxWidth: '100%',
                py: 0.5,
                borderRadius: 3
              }}
            >
              {suggestions.map((suggestion, index) => (
                <Box
                  key={suggestion.id}
                  id={`${listId}-${String(index)}`}
                  role="option"
                  aria-selected={index === activeIndex}
                  data-testid={`${kind}-suggestion`}
                  // Keeps the focus in the text while clicking
                  onMouseDown={event => {
                    event.preventDefault()
                  }}
                  onClick={() => {
                    pick(suggestion)
                  }}
                  sx={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 1.5,
                    px: 2,
                    py: 0.75,
                    cursor: 'pointer',
                    backgroundColor:
                      index === activeIndex ? 'action.selected' : undefined,
                    '&:hover': { backgroundColor: 'action.hover' }
                  }}
                >
                  {suggestion.avatar}
                  <Box sx={{ minWidth: 0 }}>
                    <Box sx={{ typography: 'body2', fontWeight: 500 }}>
                      <Highlight
                        text={suggestion.label}
                        query={query?.query ?? ''}
                      />
                    </Box>
                    {suggestion.detail ? (
                      <Box
                        sx={{
                          typography: 'caption',
                          color: 'text.secondary',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis'
                        }}
                      >
                        {suggestion.detail}
                      </Box>
                    ) : null}
                  </Box>
                </Box>
              ))}
            </Paper>
          ) : null}
          {formatting && isFormattingOpen ? (
            <Box
              id={formattingId}
              sx={{
                ...arriving('translateY(4px)', 125),
                display: 'flex',
                alignItems: 'center',
                gap: 0.5,
                px: 1,
                py: '3px',
                borderBottom: 1,
                borderColor: 'divider'
              }}
            >
              {scribe ? (
                <ScribeBar
                  {...scribe}
                  isOpen={isScribeOpen}
                  onToggle={() => {
                    setIsScribeOpen(!isScribeOpen)
                  }}
                  disabled={disabled || message.trim() === ''}
                  isBusy={isScribeBusy}
                  onPick={prompt => {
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
                  }}
                />
              ) : null}
              <Box
                // The formats fold to the left behind the Scribe: their
                // column shrinks to nothing while they slide and fade out,
                // and they leave the tab order and the accessibility tree
                inert={isScribeOpen}
                sx={{
                  display: 'grid',
                  gridTemplateColumns: isScribeOpen ? '0fr' : '1fr',
                  flex: isScribeOpen ? '0 0 auto' : '1 1 auto',
                  minWidth: 0,
                  opacity: isScribeOpen ? 0 : 1,
                  transform: isScribeOpen ? 'translateX(-16px)' : 'none',
                  visibility: isScribeOpen ? 'hidden' : 'visible',
                  transition: `grid-template-columns 200ms ${EASE_OUT}, opacity 200ms ${EASE_OUT}, transform 200ms ${EASE_OUT}, visibility 0s linear ${isScribeOpen ? '200ms' : '0s'}`
                }}
              >
                <Box
                  role="toolbar"
                  aria-label={formatting.label}
                  data-testid="composer-formatting"
                  onKeyDown={event => {
                    const step = KEY_STEPS[event.key]
                    if (!step) return
                    event.preventDefault()
                    const next = step(activeFormat, shownFormats.length)
                    setActiveFormat(next)
                    formatButtons.current[next]?.focus()
                  }}
                  sx={{
                    display: 'flex',
                    // One line with the main formats; all of them wrap in a
                    // narrow column (beside a call), never widen it
                    flexWrap:
                      hasAllFormats && !isScribeOpen ? 'wrap' : 'nowrap',
                    alignItems: 'center',
                    gap: 0.25,
                    minWidth: 0,
                    // Clipped only while folded: the focus rings show
                    overflow: isScribeOpen ? 'hidden' : 'visible'
                  }}
                >
                  {shownFormats.map(
                    ({ format: each, group, shortcut }, index) => {
                      const Glyph = FORMAT_ICONS[each]
                      const label = formatting.labelFor(each)
                      const startsGroup =
                        index > 0 && shownFormats[index - 1]?.group !== group
                      return (
                        <Box key={each} sx={{ display: 'contents' }}>
                          {startsGroup ? (
                            <Box
                              aria-hidden
                              sx={{
                                width: '1px',
                                height: 20,
                                mx: 0.5,
                                backgroundColor: palette.divider
                              }}
                            />
                          ) : null}
                          <Tooltip
                            // No fade: half-faded, it fails the contrast (AA)
                            slotProps={{ transition: { timeout: 0 } }}
                            title={
                              <Box
                                sx={{
                                  display: 'flex',
                                  alignItems: 'center',
                                  gap: 0.5
                                }}
                              >
                                {label}
                                {shortcutKeys(shortcut).map(part => (
                                  <Box
                                    key={part}
                                    component="kbd"
                                    sx={{
                                      px: 0.5,
                                      borderRadius: 0.5,
                                      fontFamily: 'inherit',
                                      backgroundColor: theme.alpha(
                                        palette.common.white,
                                        0.2
                                      )
                                    }}
                                  >
                                    {part}
                                  </Box>
                                ))}
                              </Box>
                            }
                          >
                            <IconButton
                              ref={(element: HTMLButtonElement | null) => {
                                formatButtons.current[index] = element
                              }}
                              size="small"
                              aria-label={label}
                              aria-keyshortcuts={ariaShortcut(shortcut)}
                              data-testid={`format-${each}`}
                              tabIndex={index === activeFormat ? 0 : -1}
                              disabled={disabled}
                              // Keeps the selection of the text while clicking
                              onMouseDown={event => {
                                event.preventDefault()
                              }}
                              onFocus={() => {
                                setActiveFormat(index)
                              }}
                              onClick={() => {
                                format(each, 'pointer')
                              }}
                              sx={{
                                width: 32,
                                height: 32,
                                color: 'text.secondary'
                              }}
                            >
                              <Glyph
                                width={20}
                                height={20}
                                fill="currentColor"
                              />
                            </IconButton>
                          </Tooltip>
                        </Box>
                      )
                    }
                  )}
                </Box>
              </Box>
              {isScribeOpen ? null : (
                <IconAction
                  size="small"
                  label={formatting.moreLabel}
                  aria-expanded={hasAllFormats}
                  data-testid="composer-formatting-more"
                  onMouseDown={event => {
                    event.preventDefault()
                  }}
                  onClick={() => {
                    setHasAllFormats(!hasAllFormats)
                    setActiveFormat(0)
                  }}
                  sx={{
                    ml: 'auto',
                    alignSelf: 'flex-start',
                    width: 32,
                    height: 32,
                    color: 'text.secondary',
                    '& svg': {
                      transform: hasAllFormats ? 'rotate(180deg)' : 'none',
                      transition: `transform 200ms ${EASE_OUT}`
                    }
                  }}
                >
                  <Icon icon={ExpandMore} size={20} />
                </IconAction>
              )}
            </Box>
          ) : null}
          <Box
            sx={{
              display: 'flex',
              alignItems: 'flex-end',
              gap: 0.5,
              // The 40 px buttons sit 4 px from every edge, and one line is
              // as tall as the send button
              p: '4px'
            }}
          >
            {onAttach || hasAttachMenu ? (
              <IconAction
                size="small"
                label={attachLabel}
                disabled={disabled}
                data-testid="composer-attach"
                {...(hasAttachMenu && {
                  'aria-haspopup': 'menu',
                  'aria-expanded': attachAnchor !== null,
                  'aria-controls': attachAnchor ? attachMenuId : undefined
                })}
                onClick={event => {
                  if (hasAttachMenu) setAttachAnchor(event.currentTarget)
                  else fileInput.current?.click()
                }}
              >
                <Icon icon={AddCircle} size={24} />
              </IconAction>
            ) : (
              <Box sx={{ width: 8 }} />
            )}
            <Menu
              id={attachMenuId}
              anchorEl={attachAnchor}
              open={attachAnchor !== null}
              anchorOrigin={{ vertical: 'top', horizontal: 'left' }}
              transformOrigin={{ vertical: 'bottom', horizontal: 'left' }}
              // As the rows of the room list: rounded, inset items
              slotProps={{
                paper: { sx: { borderRadius: '16px' } },
                list: {
                  sx: {
                    p: 1,
                    '& .MuiMenuItem-root': {
                      borderRadius: '12px',
                      minHeight: 44,
                      gap: 1.5
                    },
                    '& .MuiListItemIcon-root': {
                      minWidth: 0,
                      color: 'text.secondary'
                    }
                  }
                }
              }}
              onClose={() => {
                setAttachAnchor(null)
              }}
            >
              {onAttach ? (
                <MenuItem
                  data-testid="composer-computer"
                  onClick={() => {
                    setAttachAnchor(null)
                    // In the same click: the browser opens its picker
                    fileInput.current?.click()
                  }}
                >
                  <ListItemIcon>
                    <Icon icon={Laptop} size={20} />
                  </ListItemIcon>
                  {computerLabel ?? attachLabel}
                </MenuItem>
              ) : null}
              {drive ? (
                <MenuItem
                  aria-haspopup="dialog"
                  data-testid="composer-drive"
                  onClick={() => {
                    setAttachAnchor(null)
                    drive.onClick()
                  }}
                >
                  <ListItemIcon>
                    <Icon icon={Drive} size={20} />
                  </ListItemIcon>
                  {drive.label}
                </MenuItem>
              ) : null}
              {poll ? (
                <MenuItem
                  aria-haspopup="dialog"
                  data-testid="composer-poll"
                  onClick={() => {
                    setAttachAnchor(null)
                    poll.onClick()
                  }}
                >
                  <ListItemIcon>
                    <Icon icon={Poll} size={20} />
                  </ListItemIcon>
                  {poll.label}
                </MenuItem>
              ) : null}
            </Menu>
            <Box
              sx={{
                flex: 1,
                minWidth: 0,
                display: 'flex',
                flexDirection: 'column',
                gap: 0.5
              }}
            >
              {segments.map((segment, index) =>
                segment.kind === 'code' ? (
                  <CodeCard
                    key={`code-${String(index)}`}
                    value={segment.value}
                    label={formatting?.codeLabel ?? ''}
                    removeLabel={formatting?.removeCodeLabel ?? ''}
                    disabled={disabled}
                    inputRef={element => {
                      fieldRefs.current[index] = element
                    }}
                    onChange={value => {
                      changeSegments(
                        segments.map((other, at) =>
                          at === index ? { ...other, value } : other
                        )
                      )
                    }}
                    onRemove={() => {
                      closeCard(index)
                    }}
                    onSend={send}
                    onFocus={() => {
                      setFocused(index)
                    }}
                    onLeave={direction => {
                      const next = index + (direction === 'up' ? -1 : 1)
                      setEditing(next)
                      setFocused(next)
                      focusField(
                        next,
                        direction === 'up'
                          ? (segments[next]?.value.length ?? 0)
                          : 0
                      )
                    }}
                  />
                ) : (
                  <InputBase
                    multiline
                    maxRows={8}
                    fullWidth
                    placeholder={
                      segments.length === 1 ? placeholder : undefined
                    }
                    value={segment.value}
                    disabled={disabled}
                    inputProps={{
                      'aria-label': placeholder,
                      // The first field keeps its name: the one tests and drafts know
                      'data-testid':
                        index === 0 ? 'composer-input' : 'composer-text',
                      // A text box that offers people after « @ », commands
                      // after « / » or emojis after « : »: no combobox role,
                      // which a textarea may not take (ARIA in HTML); the
                      // list and its active option are linked while it shows
                      ...((suggest ?? suggestCommands ?? suggestEmojis) && {
                        'aria-autocomplete': 'list',
                        ...(suggestions.length > 0 && {
                          'aria-controls': listId,
                          'aria-activedescendant': `${listId}-${String(activeIndex)}`
                        })
                      }),
                      onSelect: (
                        event: SyntheticEvent<
                          HTMLInputElement | HTMLTextAreaElement
                        >
                      ) => {
                        setCaret(event.currentTarget.selectionStart ?? 0)
                      }
                    }}
                    onPaste={event => {
                      // A pasted file (a screenshot) is sent like an attached one
                      const files = [...event.clipboardData.files]
                      if (files.length === 0 || !onAttach) return
                      event.preventDefault()
                      files.forEach(onAttach)
                    }}
                    onChange={event => {
                      if (index !== editing) return
                      changeText(
                        event.target.value,
                        event.target.selectionStart ?? event.target.value.length
                      )
                    }}
                    inputRef={(element: HTMLTextAreaElement | null) => {
                      fieldRefs.current[index] = element
                    }}
                    onFocus={() => {
                      setEditing(index)
                      setFocused(index)
                    }}
                    onKeyDown={handleKey}
                    // One line is as tall as the buttons, which stay at the bottom
                    sx={{
                      typography: 'body1',
                      fontSize: 15,
                      py: 0.5,
                      minHeight: 40,
                      ...(segments.length > 1 &&
                        segment.value === '' &&
                        focused !== index && { display: 'none' })
                    }}
                  />
                )
              )}
            </Box>
            {emoji ? (
              <>
                <IconAction
                  size="small"
                  label={emoji.buttonLabel}
                  aria-haspopup="dialog"
                  data-testid="composer-emoji"
                  disabled={disabled}
                  onClick={event => {
                    setEmojiAnchor(event.currentTarget)
                  }}
                >
                  <Icon icon={Smiley} size={24} />
                </IconAction>
                <Popover
                  anchorEl={emojiAnchor}
                  open={emojiAnchor !== null}
                  anchorOrigin={{ vertical: 'top', horizontal: 'right' }}
                  transformOrigin={{ vertical: 'bottom', horizontal: 'right' }}
                  onClose={() => {
                    setEmojiAnchor(null)
                  }}
                >
                  <EmojiPicker
                    label={emoji.pickerLabel}
                    categories={emoji.categories}
                    labelFor={emoji.labelFor}
                    onPick={insertEmoji}
                  />
                </Popover>
              </>
            ) : null}
            {gif ? (
              <IconAction
                size="small"
                label={gif.label}
                aria-haspopup="dialog"
                data-testid="composer-gif"
                disabled={disabled}
                onClick={gif.onClick}
              >
                <Icon icon={Gif} size={24} />
              </IconAction>
            ) : null}
            {voice ? (
              <IconAction
                size="small"
                label={voice.label}
                tooltip={voice.disabledReason ?? undefined}
                disabled={disabled || Boolean(voice.disabledReason)}
                data-testid="composer-voice"
                onClick={voice.onClick}
              >
                <Icon icon={Mic} size={24} />
              </IconAction>
            ) : null}
            {emoji || gif || voice ? null : <Box sx={{ width: 8 }} />}
          </Box>
        </Box>
        <IconAction
          label={sendLabel}
          disabled={!canSend}
          data-testid="composer-send"
          onClick={send}
          sx={roundButton}
        >
          <Icon icon={Send} />
        </IconAction>
      </Box>
    </Box>
  )
}

/**
 * A code block being written, as Slack draws it: a grey card in the font of
 * code, which keeps every space. Backspace in an empty card or its × turns
 * it back into text; Ctrl/⌘+Enter sends; the arrows leave it at its ends.
 *
 * ponytail: no Tab indentation, no colouring, no language; fences pasted in
 * the text stay text until the message is opened again
 */
function CodeCard({
  value,
  label,
  removeLabel,
  disabled,
  inputRef,
  onChange,
  onRemove,
  onSend,
  onLeave,
  onFocus
}: {
  value: string
  label: string
  removeLabel: string
  disabled: boolean
  inputRef: (element: HTMLTextAreaElement | null) => void
  onChange: (value: string) => void
  onRemove: () => void
  onSend: () => void
  onLeave: (direction: 'up' | 'down') => void
  onFocus: () => void
}): ReactElement {
  const theme = useTheme()
  return (
    <Box
      data-testid="composer-code-card"
      sx={{
        position: 'relative',
        mx: 0.5,
        border: 1,
        borderColor: 'divider',
        borderRadius: '8px',
        backgroundColor: theme.alpha(theme.vars.palette.text.primary, 0.06)
      }}
    >
      <InputBase
        multiline
        maxRows={12}
        fullWidth
        value={value}
        disabled={disabled}
        inputRef={inputRef}
        inputProps={{ 'aria-label': label, 'data-testid': 'composer-code' }}
        onFocus={onFocus}
        onChange={event => {
          onChange(event.target.value)
        }}
        onKeyDown={event => {
          const field = event.currentTarget.querySelector('textarea')
          const start = field?.selectionStart ?? 0
          const end = field?.selectionEnd ?? 0
          if (event.key === 'Backspace' && value === '') {
            event.preventDefault()
            onRemove()
          } else if (
            event.key === 'Enter' &&
            (event.metaKey || event.ctrlKey)
          ) {
            event.preventDefault()
            onSend()
          } else if (event.key === 'ArrowUp' && start === 0 && end === 0) {
            event.preventDefault()
            onLeave('up')
          } else if (
            event.key === 'ArrowDown' &&
            start === value.length &&
            end === value.length
          ) {
            event.preventDefault()
            onLeave('down')
          }
        }}
        sx={{
          px: 1.5,
          py: 1,
          pr: 5,
          fontFamily:
            'ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace',
          fontSize: 13,
          lineHeight: 1.5,
          '& textarea': { whiteSpace: 'pre', overflowX: 'auto' }
        }}
      />
      <Box sx={{ display: 'flex', position: 'absolute', top: 4, right: 4 }}>
        <IconAction
          size="small"
          label={removeLabel}
          data-testid="composer-code-remove"
          onClick={onRemove}
        >
          <Icon icon={Cross} size={16} />
        </IconAction>
      </Box>
    </Box>
  )
}
