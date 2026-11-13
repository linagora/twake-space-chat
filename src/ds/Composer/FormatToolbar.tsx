// The formats of the composer: the tools « Aa » unfolds to its right in the
// row under the text (bold, italic, link, quote, code…).
import { type ReactElement } from 'react'

import { Box, IconButton, Tooltip, useTheme } from '@linagora/twake-mui'

import { type ScribeBarProps } from './ScribeBar'
import { type FormatShortcut, type TextFormat } from './applyFormat'
import { FORMAT_ICONS } from './formatIcons'
import { ROW_ICON, rowButtonSx } from './rowButton'
import { IS_MAC, type Formatting } from './useFormatting'
import { KEY_STEPS } from '../MessageToolbar/MessageToolbar'
import { unfolding } from '../motion'

/** What the toolbar says; the `formatting` prop of the composer. */
export interface FormattingLabels {
  /** Names the toolbar: « Formatting ». */
  label: string
  labelFor: (format: TextFormat) => string
}

export type ScribeProps = Omit<
  ScribeBarProps,
  'isOpen' | 'onToggle' | 'disabled' | 'isBusy' | 'onPick'
>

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

/**
 * The formats, unfolded to the right of « Aa »: one tab stop, the arrows move
 * between the buttons. A button keeps the selection of the text while it is
 * clicked (`onMouseDown`), then applies its format to it.
 *
 * Used by: ComposerBar.
 */
export function FormatToolbar({
  labels,
  formatting,
  disabled,
  unfoldProps
}: {
  /** From `useUnfold`: marks the toolbar while it folds. */
  unfoldProps: object
  labels: FormattingLabels
  formatting: Formatting
  disabled: boolean
}): ReactElement {
  const theme = useTheme()
  const palette = theme.vars.palette
  const { shownFormats, activeFormat, setActiveFormat } = formatting
  return (
    <Box
      {...unfoldProps}
      id={formatting.id}
      role="toolbar"
      aria-label={labels.label}
      data-testid="composer-formatting"
      onKeyDown={event => {
        const step = KEY_STEPS[event.key]
        if (!step) return
        event.preventDefault()
        const next = step(activeFormat, shownFormats.length)
        setActiveFormat(next)
        // Found in the toolbar, not kept by a ref: a callback ref on the
        // child of a Tooltip, new at each render, made the Tooltip set
        // its state twice per commit, and a screen rendering the
        // composer ~50 times in a row threw « Maximum update depth »
        event.currentTarget.querySelectorAll('button')[next]?.focus()
      }}
      sx={{
        ...unfolding,
        display: 'flex',
        alignItems: 'center',
        gap: 0.25
      }}
    >
      {shownFormats.map(({ format: each, group, shortcut }, index) => {
        const Glyph = FORMAT_ICONS[each]
        const label = labels.labelFor(each)
        const startsGroup =
          index > 0 && shownFormats[index - 1]?.group !== group
        return (
          <Box key={each} sx={{ display: 'contents' }}>
            {startsGroup ? (
              <Box
                aria-hidden
                sx={{
                  width: '1px',
                  height: 16,
                  flex: 'none',
                  mx: 0.5,
                  backgroundColor: palette.divider
                }}
              />
            ) : null}
            <Tooltip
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
                        backgroundColor: theme.alpha(palette.common.white, 0.2)
                      }}
                    >
                      {part}
                    </Box>
                  ))}
                </Box>
              }
            >
              <IconButton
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
                  formatting.format(each, 'pointer')
                }}
                sx={{
                  ...rowButtonSx,
                  color: 'text.secondary'
                }}
              >
                <Glyph width={ROW_ICON} height={ROW_ICON} fill="currentColor" />
              </IconButton>
            </Tooltip>
          </Box>
        )
      })}
    </Box>
  )
}
