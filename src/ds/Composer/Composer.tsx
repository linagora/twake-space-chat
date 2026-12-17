// Local design system: the message composer, as Slack draws it: the text on
// top, a row of small tools under it (« + », Scribe, « Aa », the smiley, the
// microphone or Send: `ComposerBar`), the reply and the files above. Candidate
// for twake-ui.
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CompositionEvent,
  type KeyboardEvent,
  type RefObject,
  type ReactElement
} from 'react'

import { Cross, Icon } from '@linagora/twake-icons'
import { Box, InputBase, useTheme } from '@linagora/twake-mui'

import { useDense } from '@/ds/Density/Density'
import { IconAction } from '@/ds/IconAction/IconAction'
import { hasCommandModifier } from '@/ds/commandModifier'
import { typedTextSize } from '@/ds/rem'
import { oneLine } from '@/ds/text'

import { AttachMenu } from './AttachMenu'
import { AttachmentStrip, type ComposerAttachments } from './AttachmentStrip'
import {
  CompactLayout,
  CompactRow,
  PillTools,
  useScribeHint
} from './CompactBar'
import { ComposerBar } from './ComposerBar'
import { Trailing } from './ComposerTools'
import { type FormattingLabels, type ScribeProps } from './FormatToolbar'
import { LinkDialog, type LinkDialogLabels } from './LinkDialog'
import { MarkdownField, type FieldHandle } from './MarkdownField'
import { PlusPanel, PlusSearch, type PlusMenuLabels } from './PlusPanel'
import { ComposerPreview, PreviewToggle, usePreview } from './Preview'
import { SuggestionList } from './SuggestionList'
import { pasteLink, type TextFormat } from './applyFormat'
import { isInCodeBlock } from './isInCodeBlock'
import { eraseMention } from './mentionMarks'
import { type PlusDialogSource, type PlusSource } from './plusRows'
import {
  closeCodeBlock,
  openCodeBlock,
  parseSegments,
  serializeSegments,
  writeCode,
  type Segment
} from './segments'
import { slashActionsOf } from './slashActions'
import { withSlashFormats } from './slashFormats'
import { typedEmoticon, withTrailingEmoticon } from './typedEmoticon'
import { closedFence, fenceClosing } from './typedFence'
import {
  effectiveLayout,
  type ComposerLayout,
  type ComposerSuggestion,
  type ComposerTrigger
} from './types'
import { useCollapsedOnPhone } from './useCollapsedOnPhone'
import { useFormatting } from './useFormatting'
import { usePlusMenu } from './usePlusMenu'
import { useSuggestions } from './useSuggestions'
import { isImeEnter, isSubmitEnter } from '../imeEnter'
import { arriving, EASE_OUT } from '../motion'
import { wallpaper } from '../wallpaper'

export type { ComposerSuggestion, ComposerTrigger }

/** The name a picked suggestion wrote in the text: a room as inserted, not as listed. */
export const pickedName = (suggestion: ComposerSuggestion): string =>
  (suggestion.insert ?? suggestion.label).trim()

/** What the next message does besides being sent: answer, or correct. */
export interface ComposerContext {
  /** « Replying to Pierre », « Editing ». */
  title: string
  text: string
  cancelLabel: string
  onCancel: () => void
  /** The caption of a file may be emptied: send stays enabled. */
  allowEmpty?: boolean
}

export interface ComposerProps {
  /** Inside a dialog: no wallpaper behind the field. */
  plain?: boolean
  /** Send with no text (a caption under a file may stay empty). */
  allowEmpty?: boolean
  /** The caret goes to the end of the text when the composer appears. */
  autoFocus?: boolean
  placeholder: string
  attachLabel: string
  /** The file of the computer, in the menu of the « + »: « Add from device ». */
  computerLabel?: string
  /** The rest of the subtitle of that row: « This device • Attach photos… ». */
  computerDescription?: string
  /** The words of the panel of the « + »: close, search, nothing found. */
  attachMenu?: PlusMenuLabels
  sendLabel: string
  /**
   * The entry of the menu of Send (right click, long press, menu key):
   * « Send without sound » (#1185). Absent: no menu, and `onSend` never gets
   * the third argument.
   */
  sendSilentLabel?: string
  /**
   * « Schedule message », under it (#1185): `onSelect` gets the text and
   * what was picked in it; nothing is sent and the text stays.
   */
  schedule?: {
    label: string
    disabledReason?: string
    onSelect: (text: string, picked: readonly ComposerSuggestion[]) => void
  }
  /** The button that opens the scheduled messages of the room. */
  scheduled?: { label: string; onClick: () => void }
  disabled?: boolean
  context?: ComposerContext | null
  /** The text to start from; remount the composer (`key`) to apply another. */
  initialText?: string
  /** The suggestions already picked in `initialText` (a draft). */
  initialPicked?: readonly ComposerSuggestion[]
  /** Told when the suggestions picked in the text change. */
  onPickedChange?: (picked: readonly ComposerSuggestion[]) => void
  /** `picked`: the suggestions chosen while writing this text. */
  onSend: (
    text: string,
    picked: readonly ComposerSuggestion[],
    options?: { isSilent: true }
  ) => void
  /**
   * The words that offer suggestions (people after « @ », commands after
   * « / », emojis after « : »), asked in order: the first whose `find`
   * returns a query shows its list. Absent or empty: no completion.
   */
  triggers?: readonly ComposerTrigger[]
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
  /**
   * Filled with a function that puts the caret in the text (not on a touch
   * screen): for what closes a dialog that was opened from here.
   */
  focusRef?: RefObject<(() => void) | null>
  /** Each change of the text, as typed (for « is typing »). */
  onTextChange?: (text: string) => void
  /**
   * ↑ in an empty composer, as in Slack: corrects the last message of the
   * user. Returns false when there is none (the key then does nothing).
   */
  onEditLast?: () => boolean
  /**
   * A file of the computer. With Drive, a poll or a meeting, the « + » opens a menu of
   * them; alone, it picks the file at once. None of them: no « + ».
   */
  onAttach?: (file: File) => void
  /**
   * Files waiting to be sent, as tiles above the field (D136). Send is on
   * while there is one, even with an empty field.
   */
  attachments?: ComposerAttachments
  /** Files of Twake Drive, in the menu of the « + » (D36); absent: none. */
  drive?: PlusDialogSource
  /** A poll, in the menu of the « + » (D54); absent: none. */
  poll?: PlusDialogSource
  /**
   * How it is drawn (the setting `composerStyle`, D675): `new`, the default,
   * a row of small tools under the text; `compact`, one row with « + » and
   * the round Send or microphone button outside a pill field. Below 769 px
   * both are the Modern phone composer (D906).
   */
  layout?: ComposerLayout
  /** A meeting of Twake Calendar, in the menu of the « + » (D672); absent: none. */
  meeting?: PlusSource
  /**
   * The app actions « / » offers after the block formats (2026-12-09), with
   * the items of the « + » above (the task is in both): « Associate a
   * meeting » (its menu opens under the field `onClick` gets), « Create a
   * task » and « Create a task with the assistant » (`onClick` gets the
   * text typed besides the
   * « /query », and the composer is cleared). Absent: not listed.
   */
  associateMeeting?: { label: string; onClick: (anchor: HTMLElement) => void }
  /** « Create a task »: in the « + » after the meeting, and in « / ». */
  task?: PlusSource
  taskWithAssistant?: { label: string; onClick: (text: string) => void }
  /** The group label of those actions in the list of « / »: « Actions ». */
  actionsLabel?: string
  /**
   * Records a voice message (D54): the microphone, at the end of the row of
   * tools, takes the place of Send while there is nothing to send. `disabledReason`: why it cannot record here.
   */
  voice?: {
    label: string
    disabledReason?: string | null
    onClick: () => void
  }
  /** An emoji button in the pill that inserts at the caret; absent: none. */
  emoji?: {
    buttonLabel: string
    /** The picker, to drop in the popover; `onPick` inserts the emoji, `close` closes it. */
    picker: (onPick: (emoji: string) => void, close: () => void) => ReactElement
  }
  /**
   * The formats « Aa » unfolds in the row under the text (bold, link, code
   * blocks…, no lists); absent: no « Aa ». The Markdown they write is sent
   * as HTML.
   */
  formatting?: FormattingLabels & {
    /** Each format applied, by a button or a shortcut. */
    onFormat?: (format: TextFormat, input: 'pointer' | 'keyboard') => void
    /** Names the field of a code block: « Code ». */
    codeLabel: string
    /** Its × that turns it back into text. */
    removeCodeLabel: string
    /** The dialog of the Link button (D97). */
    linkDialog: LinkDialogLabels
  }
  /**
   * The Scribe of Twake Assistant, an icon beside « + » that unfolds its
   * options to its right (needs `formatting`); the answer of `onPick`, if
   * any, takes the place of the text. Absent: none.
   */
  scribe?: ScribeProps & {
    onPick: (prompt: string, text: string) => Promise<string | null>
  }
  /**
   * The pattern of the names picked (global, one group), marked in the field
   * as they will be sent and erased whole by Backspace; absent: no mark.
   */
  mentionPattern?: (names: readonly string[]) => RegExp | null
  /**
   * The HTML the message will be sent as (null: a plain text). With it, an
   * eye beside « Aa » (at the end of the formats row, Compact) shows the
   * message rendered, read-only, in place of the field; absent: no eye.
   */
  toHtml?: (markdown: string) => string | null
  /** Names the eye: « Preview ». */
  previewLabel?: string
}

// The `id` of each insertion done, for the life of the page
// ponytail: one number per « Mention » click, never pruned
const inserted = new Set<number>()

/**
 * The radius of the Modern field: a 28 px pill on a phone while collapsed and
 * 22 px once open, a 24 px card from 769 px up (Swann, 2026-12-11).
 * Used by: Composer.
 */
function fieldRadius(isPhone: boolean, isCollapsed: boolean): string {
  if (!isPhone) return '24px'
  return isCollapsed ? '28px' : '22px'
}

// ponytail: the screens always name them; the default keeps the panel named
const DEFAULT_PLUS_LABELS: PlusMenuLabels = {
  closeLabel: 'Close',
  searchPlaceholder: 'Type to search',
  noResultsLabel: query => `No actions found for "${query}"`
}

export function Composer({
  plain = false,
  allowEmpty = false,
  autoFocus = false,
  placeholder,
  attachLabel,
  computerLabel,
  computerDescription = '',
  attachMenu = DEFAULT_PLUS_LABELS,
  sendLabel,
  sendSilentLabel,
  schedule,
  scheduled,
  disabled = false,
  context,
  initialText = '',
  initialPicked = [],
  onPickedChange,
  onSend,
  triggers = [],
  onTextChange,
  onEditLast,
  insertion,
  onAttach,
  attachments,
  drive,
  poll,
  meeting,
  associateMeeting,
  task,
  taskWithAssistant,
  actionsLabel = 'Actions',
  voice,
  emoji,
  formatting,
  scribe,
  focusKey,
  focusRef,
  mentionPattern,
  toHtml,
  // ponytail: the screens always name it; the default keeps the eye named
  previewLabel = 'Preview',
  layout = 'new'
}: ComposerProps): ReactElement {
  const theme = useTheme()
  const isDense = useDense()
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
  const fieldRefs = useRef<(FieldHandle | null)[]>([])
  // The box of the field, which the suggestions stand over: state, not a
  // ref, as the list reads it while rendering
  const [fieldBox, setFieldBox] = useState<HTMLElement | null>(null)
  // The row of Compact (« + », pill, send): the panel of « + » starts at the
  // « + », not at the pill
  const [rowBox, setRowBox] = useState<HTMLElement | null>(null)
  // The field of the text being written
  const input = {
    get current(): FieldHandle | null {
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
  // The caret at the end of the message, whose last segment is text
  const focusEnd = (): void => {
    const element = fieldRefs.current[segments.length - 1]
    element?.focus()
    element?.setSelectionRange(element.value.length, element.value.length)
  }
  const preview = usePreview(focusEnd)
  // The eye can go while the preview shows (« Markdown preview » turned off
  // in the settings): the text is back at once, as it was
  const isPreviewing = preview.isOn && toHtml !== undefined
  // The edge of the field, as the typing bar of Figma (« Input typing bar »,
  // border/main): the divider colour
  const edge = theme.vars.palette.divider
  const canSend =
    !disabled &&
    (message.trim() !== '' ||
      allowEmpty ||
      context?.allowEmpty === true ||
      (attachments?.items.length ?? 0) > 0)
  // Send shows once there is something to send; before, the microphone does
  const hasContent =
    canSend || message.trim() !== '' || (attachments?.items.length ?? 0) > 0
  // The field takes about 60% of the window instead of 8 rows (#1155)
  const [caret, setCaret] = useState(initialText.length)
  const [picked, setPickedState] = useState<ComposerSuggestion[]>([
    ...initialPicked
  ])
  const setPicked = (
    update: (current: ComposerSuggestion[]) => ComposerSuggestion[]
  ): void => {
    const next = update(picked)
    setPickedState(next)
    onPickedChange?.(next)
  }
  // Kept while `picked` stays: the field marks its text again on a new one
  const pattern = useMemo(
    () => mentionPattern?.(picked.map(pickedName)) ?? null,
    [mentionPattern, picked]
  )

  const isPasting = useRef(false)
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
  }
  // The selection, or the line of « ``` » followed by Enter, becomes a card;
  // the caret goes to the end of its code
  const openCard = (from: number, to: number, code: string): void => {
    changeSegments(openCodeBlock(segments, editing, from, to, code))
    setEditing(editing + 2)
    focusField(editing + 1, code.length)
  }
  // From a card to the text after it, `at` (its start by default), even
  // while that text is empty and hidden
  const enterTextAfter = (index: number, at = 0): void => {
    setEditing(index + 1)
    setFocused(index + 1)
    focusField(index + 1, at)
  }
  const closeCard = (index: number): void => {
    const closed = closeCodeBlock(segments, index)
    changeSegments(closed.segments)
    setEditing(index - 1)
    setCaret(closed.caret)
    focusField(index - 1, closed.caret)
  }
  const insertEmoji = (value: string): void => {
    const next = text.slice(0, caret) + value + text.slice(caret)
    const position = caret + value.length
    changeText(next, position)
    requestAnimationFrame(() => {
      input.current?.focus()
      input.current?.setSelectionRange(position, position)
    })
  }
  const insertionId = insertion?.id
  useEffect(() => {
    // A composer mounted again (a draft changed in another tab, a new room)
    // never inserts the same mention twice
    if (!insertion || inserted.has(insertion.id)) return
    inserted.add(insertion.id)
    const label = `${insertion.suggestion.label} `
    const at = Math.min(caret, text.length)
    changeText(text.slice(0, at) + label + text.slice(at), at + label.length)
    setPicked(current => [...current, insertion.suggestion])
    // The caret after the name, ready to write on
    focusField(editing, at + label.length)
    // Only a new insertion, not a new caret, inserts again
  }, [insertionId])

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
  const formats = useFormatting({
    onFormat: formatting?.onFormat,
    scribe,
    text,
    message,
    input,
    changeText,
    openCard,
    replaceText
  })
  // A phone shows one row until the field is used or holds something
  const collapse = useCollapsedOnPhone({
    hasContent:
      hasContent || Boolean(context) || isPreviewing || formats.tool !== null
  })
  const { isCollapsed, isPhone } = collapse
  // The layout really drawn, decided here alone: a phone is always Modern (D906)
  const isCompact = effectiveLayout(layout, isPhone) === 'compact'
  const hint = useScribeHint(message.trim() === '')
  // « / » at the start of a line offers the block formats first, then the
  // app actions (`slashActions`)
  const fileInput = useRef<HTMLInputElement>(null)
  // The « + » panel, and the search that takes the place of the text
  const plus = usePlusMenu(
    {
      computer: onAttach && {
        label: computerLabel ?? attachLabel,
        description: computerDescription,
        onClick: () => fileInput.current?.click()
      },
      drive,
      poll,
      meeting,
      task
    },
    () => input.current?.focus()
  )
  const withoutQuery = (from: number, to: number): string =>
    text.slice(0, from) + text.slice(to)
  const rest = (from: number, to: number): string =>
    serializeSegments(
      segments.map((segment, index) =>
        index === editing
          ? { ...segment, value: withoutQuery(from, to) }
          : segment
      )
    ).trim()
  const actions = {
    label: actionsLabel,
    hasText: (from: number, to: number) => rest(from, to) !== '',
    items: slashActionsOf(
      {
        computer: onAttach
          ? { label: computerLabel ?? attachLabel }
          : undefined,
        drive,
        poll,
        meeting,
        associateMeeting,
        task,
        taskWithAssistant
      },
      {
        remove: (from, to) => {
          changeText(withoutQuery(from, to), from)
          focusField(editing, from)
        },
        rest,
        clear: () => {
          clear()
        },
        openFile: () => fileInput.current?.click(),
        anchor: fieldBox
      }
    )
  }
  const allTriggers = formatting
    ? withSlashFormats(
        triggers,
        formatting,
        formats.format,
        actions,
        text,
        caret
      )
    : triggers
  const suggestions = useSuggestions({
    triggers: allTriggers,
    text,
    caret,
    apply: (next, position) => {
      changeText(next, position)
      requestAnimationFrame(() => {
        input.current?.focus()
        input.current?.setSelectionRange(position, position)
      })
    },
    onPicked: suggestion => {
      setPicked(current => [...current, suggestion])
    }
  })

  useEffect(() => {
    if (!autoFocus) return
    // After the dialog around it took the focus
    const frame = requestAnimationFrame(() => {
      focusField(0, initialText.length)
    })
    return () => {
      cancelAnimationFrame(frame)
    }
  }, []) // on mount only

  useEffect(() => {
    if (!focusRef) return
    focusRef.current = () => {
      if (!window.matchMedia('(pointer: fine)').matches) return
      const element = input.current
      element?.focus({ preventScroll: true })
      // At the end, as when answering or correcting a message
      element?.setSelectionRange(element.value.length, element.value.length)
    }
  })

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

  // The field empties without `changeSegments`: the draft is told too
  const clear = (): void => {
    onTextChange?.('')
    setSegments([{ kind: 'text', value: '' }])
    setEditing(0)
    setPicked(() => [])
    setCaret(0)
    preview.reset()
  }
  const submit = (options?: { isSilent: true }): void => {
    if (!canSend) return
    const sent = withTrailingEmoticon(message)
    if (options) onSend(sent, picked, options)
    else onSend(sent, picked)
    clear()
  }
  const send = (): void => {
    submit()
  }
  const sendSilently = (): void => {
    submit({ isSilent: true })
  }
  const scheduleEntry = schedule && {
    ...schedule,
    onSelect: () => {
      schedule.onSelect(message, picked)
    }
  }
  // Backspace right after a marked name erases it whole, as in Slack; it
  // is no longer picked once no other copy is left
  const eraseMentionBefore = (event: KeyboardEvent): void => {
    const erased = eraseMention(event, text, input.current, pattern)
    if (!erased) return
    event.preventDefault()
    changeText(erased.text, erased.caret)
    setPicked(current =>
      current.filter(suggestion => erased.names.has(pickedName(suggestion)))
    )
    focusField(editing, erased.caret)
  }
  const handleKey = (event: KeyboardEvent): void => {
    // A key that ends a composition (an accent, the predictive text of
    // macOS) belongs to it: an Enter here sent the message while the field,
    // written back at the end of the composition, kept it for a second send.
    // Safari reports the confirming Enter with isComposing false (isImeEnter)
    if (event.nativeEvent.isComposing || isImeEnter(event)) return
    if (formatting && formats.handleShortcut(event)) return
    if (suggestions.handleKey(event)) return
    // A Backspace: none of the keys below
    eraseMentionBefore(event)
    // Alt+↑ is the previous room (Settings › Shortcuts), not an edit
    if (
      event.key === 'ArrowUp' &&
      !hasCommandModifier(event) &&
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
      // what follows the fence on its line is the code, not a language tag
      const start = fence.index + (fence[1] ?? '').length
      openCard(start, caret, text.slice(start + 3, caret))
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
    // Compact: Escape folds the row of formats or of the Scribe first
    if (event.key === 'Escape' && isCompact && formats.tool) {
      event.preventDefault()
      formats.closeTool()
      return
    }
    if (event.key === 'Escape' && context) {
      event.preventDefault()
      context.onCancel()
    }
  }

  const eye = toHtml ? (
    <PreviewToggle
      label={previewLabel}
      isOn={isPreviewing}
      disabled={disabled || message.trim() === ''}
      onToggle={preview.toggle}
    />
  ) : null
  const attachProps = {
    attachLabel,
    closeLabel: attachMenu.closeLabel,
    disabled,
    onAttach,
    plus,
    fileInput
  }
  const isTextEmpty = message.trim() === ''
  // The files and the reply: in the field of Modern, over the pill of Compact
  const above = (
    <>
      {attachments && attachments.items.length > 0 ? (
        <AttachmentStrip {...attachments} />
      ) : null}
      {context ? <ContextCard context={context} /> : null}
    </>
  )
  // The list of suggestions and the dialog of the link, over the field
  const popups = (
    <>
      <PlusPanel
        menu={plus}
        labels={attachMenu}
        anchor={isCompact ? rowBox : fieldBox}
      />
      {suggestions.suggestions.length > 0 && suggestions.kind ? (
        <SuggestionList
          id={suggestions.listId}
          kind={suggestions.kind}
          label={suggestions.label}
          query={suggestions.query}
          suggestions={suggestions.suggestions}
          activeIndex={suggestions.activeIndex}
          anchor={fieldBox}
          onPick={suggestion => {
            suggestions.pick(suggestion)
          }}
        />
      ) : null}
      {formatting && formats.link ? (
        <LinkDialog
          target={formats.link}
          labels={formatting.linkDialog}
          onSubmit={formats.submitLink}
          onCancel={formats.closeLink}
        />
      ) : null}
    </>
  )
  const scribeProps = formatting && scribe ? scribe : undefined
  const fieldShape = isCompact ? 'pill' : isCollapsed ? 'row' : 'tools'
  const trailing = (
    <Trailing
      layout="compact"
      voice={voice}
      sendLabel={sendLabel}
      sendSilentLabel={sendSilentLabel}
      schedule={scheduleEntry}
      disabled={disabled}
      hasContent={hasContent}
      canSend={canSend}
      onSend={send}
      onSendSilently={sendSilently}
    />
  )
  const fields = (
    <Box
      sx={{
        flex: 1,
        minWidth: 0,
        // The search takes its place while the « + » is open; the draft
        // stays mounted, hidden, and comes back as it was
        display: plus.isOpen ? 'none' : 'flex',
        flexDirection: 'column',
        gap: 0.5
      }}
    >
      {isPreviewing ? (
        <ComposerPreview
          html={toHtml(message)}
          text={message}
          shape={fieldShape}
          onEdit={preview.edit}
        />
      ) : null}
      {/* The fields leave while the preview shows */}
      {(isPreviewing ? [] : segments).map((segment, index) =>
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
            onChange={(value, previous) => {
              // « ``` » typed at the end of the code ends the card,
              // the letter that committed a dead backtick going
              // into the text after it
              const closed = fenceClosing(previous, value)
              const { code, after } = closed ?? {
                code: value,
                after: ''
              }
              changeSegments(writeCode(segments, index, code, after))
              if (closed) enterTextAfter(index, after.length)
            }}
            onRemove={() => {
              closeCard(index)
            }}
            onSend={send}
            onFocus={() => {
              setFocused(index)
            }}
            onLeave={direction => {
              if (direction === 'down') {
                enterTextAfter(index)
                return
              }
              setEditing(index - 1)
              setFocused(index - 1)
              focusField(index - 1, segments[index - 1]?.value.length ?? 0)
            }}
          />
        ) : (
          <MarkdownField
            key={`text-${String(index)}`}
            shape={fieldShape}
            placeholder={segments.length === 1 ? placeholder : undefined}
            value={segment.value}
            mentionPattern={pattern}
            disabled={disabled}
            // The first field keeps its name: the one tests and drafts know
            testId={index === 0 ? 'composer-input' : 'composer-text'}
            aria={{
              'aria-label': placeholder,
              // A text box that offers people after « @ », commands
              // after « / » or emojis after « : »; the list and its
              // active option are linked while it shows
              ...(allTriggers.length > 0 && {
                'aria-autocomplete': 'list',
                ...(suggestions.suggestions.length > 0 && {
                  'aria-controls': suggestions.listId,
                  'aria-activedescendant': `${suggestions.listId}-${String(suggestions.activeIndex)}`
                })
              })
            }}
            onSelect={setCaret}
            onPaste={event => {
              // The change a paste makes is no typing: no emoticon in it
              isPasting.current = true
              setTimeout(() => {
                isPasting.current = false
              }, 0)
              const field = fieldRefs.current[index]
              const link =
                index === editing && field
                  ? pasteLink(
                      text,
                      field.selectionStart,
                      field.selectionEnd,
                      event.clipboardData.getData('text/plain')
                    )
                  : null
              if (link) {
                event.preventDefault()
                changeText(
                  text.slice(0, link.from) + link.insert + text.slice(link.to),
                  link.selection[1]
                )
                focusField(index, link.selection[1])
                return
              }
              // A pasted file (a screenshot) is sent like an attached one
              const files = [...event.clipboardData.files]
              if (files.length === 0 || !onAttach) return
              event.preventDefault()
              files.forEach(onAttach)
            }}
            onChange={(value, at) => {
              if (index !== editing) return
              // « ```code``` » becomes a card once its closing
              // « ``` » is typed, the caret in the text after it
              const fence = formatting ? closedFence(text, value, at) : null
              // « :D » followed by a space or a new line becomes its emoji
              const emoticon = typedEmoticon(text, value, at, isPasting.current)
              if (emoticon) {
                changeText(emoticon.text, emoticon.caret)
                focusField(index, emoticon.caret)
              } else if (fence) {
                const { from, to, code, tail } = fence
                changeSegments(
                  openCodeBlock(segments, index, from, to, code, tail)
                )
                enterTextAfter(index + 1, tail.length)
              } else changeText(value, at)
            }}
            inputRef={handle => {
              fieldRefs.current[index] = handle
            }}
            onFocus={() => {
              setEditing(index)
              setFocused(index)
            }}
            onKeyDown={handleKey}
            isHidden={
              segments.length > 1 && segment.value === '' && focused !== index
            }
          />
        )
      )}
    </Box>
  )
  const body = (
    <>
      {fields}
      {plus.isOpen ? <PlusSearch menu={plus} labels={attachMenu} /> : null}
    </>
  )
  // More than one row: a line break or a card, a file, a reply, an open row
  // of tools or the hint. A soft wrap keeps the radius the 100 px clamps to the
  // height of the box
  const isTall =
    segments.length > 1 ||
    text.includes('\n') ||
    Boolean(context) ||
    (attachments?.items.length ?? 0) > 0 ||
    formats.tool !== null ||
    hint.isShown
  return (
    <Box
      // The typing bar of the Feed of Twake Space: 16 px around, 8 px before
      // the send button, a field rounded as a pill (D167); 8 px above, the
      // fade of the timeline is the edge
      sx={theme => {
        const padding = theme.spacing(isDense ? 1 : 2)
        // From 769 px a floating composer is a card: FloatingComposer gives
        // it its margins, so it adds none
        if (plain && !isPhone) return { p: 0 }
        return {
          p: padding,
          pt: theme.spacing(1),
          // The last thing of a room on a phone, with no bottom bar under it:
          // clear of the home indicator (viewport-fit=cover, D634); 0 elsewhere
          pb: `calc(${padding} + env(safe-area-inset-bottom, 0px))`,
          ...(plain ? {} : wallpaper(theme))
        }
      }}
      data-testid="composer"
      {...collapse.handlers}
    >
      <Box
        ref={setRowBox}
        sx={{
          display: 'flex',
          // Compact: the round buttons are as tall as a one-row field, so
          // they stay level with it, and at the bottom once it grows (D948)
          alignItems: isCompact && !isTall ? 'center' : 'flex-end',
          gap: 1
        }}
      >
        {isCompact ? (
          <CompactLayout
            fieldRef={setFieldBox}
            attach={<AttachMenu {...attachProps} layout="compact" />}
            above={above}
            row={
              <CompactRow
                formatting={formatting}
                formats={formats}
                scribe={scribeProps}
                preview={eye}
                isTextEmpty={isTextEmpty}
                disabled={disabled}
                hint={hint.isShown ? scribe?.emptyHint : undefined}
              />
            }
            popups={popups}
            fields={body}
            tools={
              <PillTools
                formatting={formatting}
                formats={formats}
                scribe={scribeProps}
                isTextEmpty={isTextEmpty}
                emoji={emoji}
                onEmoji={insertEmoji}
                scheduled={scheduled}
                disabled={disabled}
                onEmptyScribe={hint.show}
              />
            }
            trailing={trailing}
            isTall={isTall}
          />
        ) : (
          <Box
            ref={setFieldBox}
            data-testid="composer-field"
            sx={{
              position: 'relative',
              flex: 1,
              minWidth: 0,
              display: 'flex',
              flexDirection: isCollapsed ? 'row' : 'column',
              alignItems: isCollapsed ? 'center' : undefined,
              // Collapsed: no gap, so the 8 px of the field itself are the whole
              // distance from « + » to the text; the inset of « + » and the
              // microphone is the one the bar gives them expanded, so they do
              // not move on expand
              px: isCollapsed ? (isDense ? 0.5 : 1) : undefined,
              border: 1,
              borderColor: edge,
              // The radius eases between the shapes (the theme cuts it with
              // « reduce motion »)
              borderRadius: fieldRadius(isPhone, isCollapsed),
              transition: `border-radius 150ms ${EASE_OUT}`,
              backgroundColor: 'background.paper'
            }}
          >
            {above}
            {popups}
            <Box
              sx={{
                // Text on top, the row of tools under it (mockup of 2026-11-13)
                display: 'flex',
                // Collapsed, the field is the middle of the row
                flex: isCollapsed ? 1 : undefined,
                minWidth: 0,
                px: isCollapsed ? 0 : isDense ? 1 : 1.75,
                pt: isDense ? 0.5 : 1,
                // Collapsed: the field pads itself 8 px above and under its
                // text (the `row` shape), so the placeholder is centred
                pb: isCollapsed ? (isDense ? 0.5 : 1) : 0.25
              }}
            >
              {body}
            </Box>
            <ComposerBar
              attach={attachProps}
              formatting={formatting}
              formats={formats}
              scribe={scribeProps}
              isTextEmpty={isTextEmpty}
              preview={eye}
              isCollapsed={isCollapsed}
              emoji={emoji}
              onEmoji={insertEmoji}
              voice={voice}
              scheduled={scheduled}
              send={{
                label: sendLabel,
                silentLabel: sendSilentLabel,
                schedule: scheduleEntry,
                hasContent,
                canSend,
                onSend: send,
                onSendSilently: sendSilently
              }}
            />
          </Box>
        )}
      </Box>
    </Box>
  )
}

/**
 * The reply or the correction above the field: its title and text on one line
 * each, and a button that cancels it.
 *
 * Used by: Composer.
 */
function ContextCard({ context }: { context: ComposerContext }): ReactElement {
  return (
    <Box
      data-testid="composer-context"
      sx={{
        // Used many times a day: barely a motion
        ...arriving('translateY(4px)', 125),
        display: 'flex',
        alignItems: 'center',
        gap: 1,
        // Inside the field, 4 px from its edge: the field keeps its
        // border all around
        m: '4px 4px 0',
        pl: 1.5,
        pr: 0.5,
        py: 0.5,
        borderRadius: '18px',
        backgroundColor: 'action.hover'
      }}
    >
      <Box sx={{ flex: 1, minWidth: 0, typography: 'body2' }}>
        {/* One line each, in the order of their own words: a long
            Matrix id stays clear of Cancel */}
        <Box
          dir="auto"
          sx={{ fontWeight: 500, color: 'primary.main', ...oneLine }}
        >
          {context.title}
        </Box>
        <Box dir="auto" sx={{ color: 'text.secondary', ...oneLine }}>
          {context.text}
        </Box>
      </Box>
      <IconAction
        size="small"
        label={context.cancelLabel}
        data-testid="composer-context-cancel"
        onClick={context.onCancel}
      >
        <Icon icon={Cross} />
      </IconAction>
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
  /**
   * Each change, with the code it is a change of: the code before the
   * change, or before the composition it ends (a dead key, an IME); while
   * one is in progress, the value itself (no change to act on yet).
   */
  onChange: (value: string, previous: string) => void
  onRemove: () => void
  onSend: () => void
  onLeave: (direction: 'up' | 'down') => void
  onFocus: () => void
}): ReactElement {
  const theme = useTheme()
  // The code when a composition began, null outside one: the card never
  // ends while an accent is still marked (Chrome sends the input of its
  // commit before compositionend, none after), only once it is committed
  const composedFrom = useRef<string | null>(null)
  return (
    <Box
      data-testid="composer-code-card"
      sx={{
        position: 'relative',
        // Room around the card, so that it never touches the edges of the field
        m: 1,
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
        inputProps={{
          'aria-label': label,
          'data-testid': 'composer-code',
          onCompositionStart: () => {
            composedFrom.current = value
          },
          onCompositionEnd: (event: CompositionEvent<HTMLTextAreaElement>) => {
            const from = composedFrom.current ?? value
            composedFrom.current = null
            onChange(event.currentTarget.value, from)
          },
          // A browser may drop compositionend when the focus leaves mid-way
          onBlur: () => {
            composedFrom.current = null
          }
        }}
        onFocus={onFocus}
        onChange={event => {
          const next = event.target.value
          onChange(next, composedFrom.current === null ? value : next)
        }}
        onKeyDown={event => {
          // InputBase hands onKeyDown to the textarea itself: currentTarget is it
          const field = event.currentTarget
          const start = field.selectionStart ?? 0
          const end = field.selectionEnd ?? 0
          if (event.key === 'Backspace' && value === '') {
            event.preventDefault()
            onRemove()
          } else if (isSubmitEnter(event) && (event.metaKey || event.ctrlKey)) {
            event.preventDefault()
            onSend()
          } else if (hasCommandModifier(event)) {
            // Alt+↑/↓: a shortcut of the page, the caret leaves nothing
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
          px: 2,
          py: 1.5,
          pr: 5,
          fontFamily:
            'ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace',
          ...typedTextSize(13),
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
