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

import { Cross, Icon, Send } from '@linagora/twake-icons'
import {
  Box,
  IconButton,
  InputBase,
  Paper,
  Popover,
  useTheme
} from '@linagora/twake-mui'

import { findCommandQuery } from '@/domain/botCommand'

import { findMentionQuery } from './findMentionQuery'
import { isInCodeBlock } from './isInCodeBlock'
import { EmojiPicker, type EmojiCategory } from '../EmojiPicker/EmojiPicker'
import { AddCircle, Smiley } from '../icons'
import { arriving } from '../motion'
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
}

export interface ComposerProps {
  placeholder: string
  attachLabel: string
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
   * A suggestion to insert from outside (« Mention » on a profile): each new
   * `id` inserts it at the caret, as if picked after « @ ».
   */
  insertion?: { id: number; suggestion: ComposerSuggestion } | null
  /** Each change of the text, as typed (for « is typing »). */
  onTextChange?: (text: string) => void
  /**
   * ↑ in an empty composer, as in Slack: corrects the last message of the
   * user. Returns false when there is none (the key then does nothing).
   */
  onEditLast?: () => boolean
  /** Absent: no file can be sent here, the « + » is hidden. */
  onAttach?: (file: File) => void
  /** An emoji button in the pill that inserts at the caret; absent: none. */
  emoji?: {
    buttonLabel: string
    pickerLabel: string
    categories: readonly EmojiCategory[]
    labelFor: (emoji: string) => string
  }
}

export function Composer({
  placeholder,
  attachLabel,
  sendLabel,
  disabled = false,
  context,
  initialText = '',
  onSend,
  suggest,
  suggestionsLabel,
  suggestCommands,
  commandsLabel,
  onTextChange,
  onEditLast,
  insertion,
  onAttach,
  emoji
}: ComposerProps): ReactElement {
  const theme = useTheme()
  // CSS variables: the colours follow the light or dark scheme
  const palette = theme.vars.palette
  const [text, setText] = useState(initialText)
  const fileInput = useRef<HTMLInputElement>(null)
  const input = useRef<HTMLTextAreaElement>(null)
  const canSend = !disabled && text.trim() !== ''
  const listId = useId()
  const [caret, setCaret] = useState(initialText.length)
  const [picked, setPicked] = useState<ComposerSuggestion[]>([])
  const [active, setActive] = useState(0)
  // Escape closes the list until another « @ » is typed
  const [dismissedAt, setDismissedAt] = useState<number | null>(null)
  // What the caret is in: a « @person » anywhere, or a « /command » at the
  // start; the list offers one or the other
  const command = suggestCommands ? findCommandQuery(text, caret) : null
  const mention = !command && suggest ? findMentionQuery(text, caret) : null
  const query = command ?? mention
  const suggestions =
    query && query.start !== dismissedAt
      ? command
        ? (suggestCommands?.(command.query) ?? [])
        : (suggest?.(query.query) ?? [])
      : []
  const listLabel = command ? commandsLabel : suggestionsLabel
  const activeIndex = Math.min(active, suggestions.length - 1)

  const changeText = (next: string, nextCaret: number): void => {
    setText(next)
    setCaret(nextCaret)
    setActive(0)
    onTextChange?.(next)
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
    setText(current => {
      const at = Math.min(caret, current.length)
      return current.slice(0, at) + inserted + current.slice(at)
    })
    setPicked(current => [...current, insertion.suggestion])
    input.current?.focus()
    // Only a new insertion, not a new caret, inserts again
  }, [insertionId])

  const pick = (suggestion: ComposerSuggestion): void => {
    if (!query) return
    // A command keeps its « / »: the text shows what the bot gets
    const inserted = `${command ? '/' : ''}${suggestion.label} `
    const next = text.slice(0, query.start) + inserted + text.slice(caret)
    const position = query.start + inserted.length
    changeText(next, position)
    if (!command) setPicked(current => [...current, suggestion])
    requestAnimationFrame(() => {
      input.current?.focus()
      input.current?.setSelectionRange(position, position)
    })
  }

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
    onSend(text, picked)
    setText('')
    setPicked([])
    setCaret(0)
  }
  const handleKey = (event: KeyboardEvent): void => {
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
      text === '' &&
      !context &&
      onEditLast?.() === true
    ) {
      event.preventDefault()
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
          <IconButton
            size="small"
            aria-label={context.cancelLabel}
            title={context.cancelLabel}
            onClick={context.onCancel}
          >
            <Icon icon={Cross} />
          </IconButton>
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
            display: 'flex',
            alignItems: 'flex-end',
            gap: 0.5,
            // With the border, the 40 px buttons sit 4 px from every edge and
            // the field is as tall as the send button
            p: '3px',
            border: 1,
            borderColor: 'divider',
            borderRadius: '12px',
            backgroundColor: 'background.paper'
          }}
        >
          {suggestions.length > 0 ? (
            <Paper
              id={listId}
              role="listbox"
              aria-label={listLabel}
              data-testid={
                command ? 'command-suggestions' : 'mention-suggestions'
              }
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
                  data-testid={
                    command ? 'command-suggestion' : 'mention-suggestion'
                  }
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
                      {suggestion.label}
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
          {onAttach ? (
            <IconButton
              size="small"
              aria-label={attachLabel}
              title={attachLabel}
              disabled={disabled}
              onClick={() => fileInput.current?.click()}
            >
              <Icon icon={AddCircle} size={24} />
            </IconButton>
          ) : (
            <Box sx={{ width: 8 }} />
          )}
          <InputBase
            multiline
            maxRows={8}
            fullWidth
            placeholder={placeholder}
            value={text}
            disabled={disabled}
            inputProps={{
              'aria-label': placeholder,
              'data-testid': 'composer-input',
              // A combobox while « @ » offers people or « / » commands
              ...((suggest ?? suggestCommands) && {
                role: 'combobox',
                'aria-autocomplete': 'list',
                'aria-expanded': suggestions.length > 0,
                'aria-controls': listId,
                'aria-activedescendant':
                  suggestions.length > 0
                    ? `${listId}-${String(activeIndex)}`
                    : undefined
              }),
              onSelect: (
                event: SyntheticEvent<HTMLInputElement | HTMLTextAreaElement>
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
              changeText(
                event.target.value,
                event.target.selectionStart ?? event.target.value.length
              )
            }}
            inputRef={input}
            onKeyDown={handleKey}
            // One line is as tall as the buttons, which stay at the bottom
            sx={{ typography: 'body1', fontSize: 15, py: 0.5, minHeight: 40 }}
          />
          {emoji ? (
            <>
              <IconButton
                size="small"
                aria-label={emoji.buttonLabel}
                title={emoji.buttonLabel}
                aria-haspopup="dialog"
                data-testid="composer-emoji"
                disabled={disabled}
                onClick={event => {
                  setEmojiAnchor(event.currentTarget)
                }}
              >
                <Icon icon={Smiley} size={24} />
              </IconButton>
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
          ) : (
            <Box sx={{ width: 8 }} />
          )}
        </Box>
        <IconButton
          aria-label={sendLabel}
          title={sendLabel}
          disabled={!canSend}
          data-testid="composer-send"
          onClick={send}
          sx={{
            width: 48,
            height: 48,
            color: palette.common.white,
            backgroundColor: palette.primary.main,
            '&:hover': { backgroundColor: palette.primary.dark },
            '&.Mui-disabled': {
              color: palette.common.white,
              backgroundColor: theme.alpha(palette.primary.main, 0.3)
            }
          }}
        >
          <Icon icon={Send} />
        </IconButton>
      </Box>
    </Box>
  )
}
