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

export const pickedName = (suggestion: ComposerSuggestion): string =>
  (suggestion.insert ?? suggestion.label).trim()

export interface ComposerContext {
  title: string
  text: string
  cancelLabel: string
  onCancel: () => void
  allowEmpty?: boolean
}

export interface ComposerProps {
  plain?: boolean
  allowEmpty?: boolean
  autoFocus?: boolean
  placeholder: string
  attachLabel: string
  computerLabel?: string
  computerDescription?: string
  attachMenu?: PlusMenuLabels
  sendLabel: string
  sendSilentLabel?: string
  schedule?: {
    label: string
    disabledReason?: string
    onSelect: (text: string, picked: readonly ComposerSuggestion[]) => void
  }
  scheduled?: { label: string; onClick: () => void }
  disabled?: boolean
  context?: ComposerContext | null
  initialText?: string
  initialPicked?: readonly ComposerSuggestion[]
  onPickedChange?: (picked: readonly ComposerSuggestion[]) => void
  onSend: (
    text: string,
    picked: readonly ComposerSuggestion[],
    options?: { isSilent: true }
  ) => void
  triggers?: readonly ComposerTrigger[]
  insertion?: { id: number; suggestion: ComposerSuggestion } | null
  focusKey?: string
  focusRef?: RefObject<(() => void) | null>
  onTextChange?: (text: string) => void
  onEditLast?: () => boolean
  onAttach?: (file: File) => void
  attachments?: ComposerAttachments
  drive?: PlusDialogSource
  poll?: PlusDialogSource
  layout?: ComposerLayout
  meeting?: PlusSource
  associateMeeting?: { label: string; onClick: (anchor: HTMLElement) => void }
  task?: PlusSource
  taskWithAssistant?: { label: string; onClick: (text: string) => void }
  actionsLabel?: string
  voice?: {
    label: string
    disabledReason?: string | null
    onClick: () => void
  }
  emoji?: {
    buttonLabel: string
    picker: (onPick: (emoji: string) => void, close: () => void) => ReactElement
  }
  formatting?: FormattingLabels & {
    onFormat?: (format: TextFormat, input: 'pointer' | 'keyboard') => void
    codeLabel: string
    removeCodeLabel: string
    linkDialog: LinkDialogLabels
  }
  scribe?: ScribeProps & {
    onPick: (prompt: string, text: string) => Promise<string | null>
  }
  mentionPattern?: (names: readonly string[]) => RegExp | null
  toHtml?: (markdown: string) => string | null
  previewLabel?: string
}

const inserted = new Set<number>()

function fieldRadius(isPhone: boolean, isCollapsed: boolean): string {
  if (!isPhone) return '24px'
  return isCollapsed ? '28px' : '22px'
}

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
  previewLabel = 'Preview',
  layout = 'new'
}: ComposerProps): ReactElement {
  const theme = useTheme()
  const isDense = useDense()
  const [segments, setSegments] = useState<Segment[]>(() =>
    formatting
      ? parseSegments(initialText)
      : [{ kind: 'text', value: initialText }]
  )
  const [editing, setEditing] = useState(0)
  const [focused, setFocused] = useState<number | null>(null)
  const text = segments[editing]?.value ?? ''
  const message = serializeSegments(segments)
  const fieldRefs = useRef<(FieldHandle | null)[]>([])
  const [fieldBox, setFieldBox] = useState<HTMLElement | null>(null)
  const [rowBox, setRowBox] = useState<HTMLElement | null>(null)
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
  const focusEnd = (): void => {
    const element = fieldRefs.current[segments.length - 1]
    element?.focus()
    element?.setSelectionRange(element.value.length, element.value.length)
  }
  const preview = usePreview(focusEnd)
  const isPreviewing = preview.isOn && toHtml !== undefined
  const edge = theme.vars.palette.divider
  const canSend =
    !disabled &&
    (message.trim() !== '' ||
      allowEmpty ||
      context?.allowEmpty === true ||
      (attachments?.items.length ?? 0) > 0)
  const hasContent =
    canSend || message.trim() !== '' || (attachments?.items.length ?? 0) > 0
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
  const openCard = (from: number, to: number, code: string): void => {
    changeSegments(openCodeBlock(segments, editing, from, to, code))
    setEditing(editing + 2)
    focusField(editing + 1, code.length)
  }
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
    if (!insertion || inserted.has(insertion.id)) return
    inserted.add(insertion.id)
    const label = `${insertion.suggestion.label} `
    const at = Math.min(caret, text.length)
    changeText(text.slice(0, at) + label + text.slice(at), at + label.length)
    setPicked(current => [...current, insertion.suggestion])
    focusField(editing, at + label.length)
    // Only a new insertion, not a new caret, inserts again
  }, [insertionId])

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
  const collapse = useCollapsedOnPhone({
    hasContent:
      hasContent || Boolean(context) || isPreviewing || formats.tool !== null
  })
  const { isCollapsed, isPhone } = collapse
  const isCompact = effectiveLayout(layout, isPhone) === 'compact'
  const hint = useScribeHint(message.trim() === '')
  const fileInput = useRef<HTMLInputElement>(null)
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
    const frame = requestAnimationFrame(() => {
      focusField(0, initialText.length)
    })
    return () => {
      cancelAnimationFrame(frame)
    }
  }, [])

  useEffect(() => {
    if (!focusRef) return
    focusRef.current = () => {
      if (!window.matchMedia('(pointer: fine)').matches) return
      const element = input.current
      element?.focus({ preventScroll: true })
      element?.setSelectionRange(element.value.length, element.value.length)
    }
  })

  useEffect(() => {
    if (focusKey === undefined) return
    if (!window.matchMedia('(pointer: fine)').matches) return
    if (document.activeElement?.matches(':focus-visible')) return
    input.current?.focus({ preventScroll: true })
  }, [focusKey])

  const contextText = context?.text
  useEffect(() => {
    if (contextText === undefined) return
    const element = input.current
    element?.focus()
    element?.setSelectionRange(element.value.length, element.value.length)
  }, [contextText])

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
    if (event.nativeEvent.isComposing || isImeEnter(event)) return
    if (formatting && formats.handleShortcut(event)) return
    if (suggestions.handleKey(event)) return
    eraseMentionBefore(event)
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
    const fence = /(^|\n)```[^\n`]*$/.exec(text.slice(0, caret))
    if (
      formatting &&
      fence &&
      event.key === 'Enter' &&
      !event.shiftKey &&
      (text[caret] ?? '\n') === '\n'
    ) {
      event.preventDefault()
      const start = fence.index + (fence[1] ?? '').length
      openCard(start, caret, text.slice(start + 3, caret))
      return
    }
    if (
      event.key === 'Enter' &&
      !event.shiftKey &&
      !isInCodeBlock(text, caret)
    ) {
      event.preventDefault()
      send()
    }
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
  const above = (
    <>
      {attachments && attachments.items.length > 0 ? (
        <AttachmentStrip {...attachments} />
      ) : null}
      {context ? <ContextCard context={context} /> : null}
    </>
  )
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
            testId={index === 0 ? 'composer-input' : 'composer-text'}
            aria={{
              'aria-label': placeholder,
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
              const files = [...event.clipboardData.files]
              if (files.length === 0 || !onAttach) return
              event.preventDefault()
              files.forEach(onAttach)
            }}
            onChange={(value, at) => {
              if (index !== editing) return
              const fence = formatting ? closedFence(text, value, at) : null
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
  const isTall =
    segments.length > 1 ||
    text.includes('\n') ||
    Boolean(context) ||
    (attachments?.items.length ?? 0) > 0 ||
    formats.tool !== null ||
    hint.isShown
  return (
    <Box
      sx={theme => {
        const padding = theme.spacing(isDense ? 1 : 2)
        if (plain && !isPhone) return { p: 0 }
        return {
          p: padding,
          pt: theme.spacing(1),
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
              px: isCollapsed ? (isDense ? 0.5 : 1) : undefined,
              border: 1,
              borderColor: edge,
              borderRadius: fieldRadius(isPhone, isCollapsed),
              transition: `border-radius 150ms ${EASE_OUT}`,
              backgroundColor: 'background.paper'
            }}
          >
            {above}
            {popups}
            <Box
              sx={{
                display: 'flex',
                flex: isCollapsed ? 1 : undefined,
                minWidth: 0,
                px: isCollapsed ? 0 : isDense ? 1 : 1.75,
                pt: isDense ? 0.5 : 1,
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

function ContextCard({ context }: { context: ComposerContext }): ReactElement {
  return (
    <Box
      data-testid="composer-context"
      sx={{
        ...arriving('translateY(4px)', 125),
        display: 'flex',
        alignItems: 'center',
        gap: 1,
        m: '4px 4px 0',
        pl: 1.5,
        pr: 0.5,
        py: 0.5,
        borderRadius: '18px',
        backgroundColor: 'action.hover'
      }}
    >
      <Box sx={{ flex: 1, minWidth: 0, typography: 'body2' }}>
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
  onChange: (value: string, previous: string) => void
  onRemove: () => void
  onSend: () => void
  onLeave: (direction: 'up' | 'down') => void
  onFocus: () => void
}): ReactElement {
  const theme = useTheme()
  const composedFrom = useRef<string | null>(null)
  return (
    <Box
      data-testid="composer-code-card"
      sx={{
        position: 'relative',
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
