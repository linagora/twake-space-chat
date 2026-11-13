// The formatting toolbar of the composer, as in Slack: a tab on the edge of
// the field that unfolds the bar of formats (and the Scribe) over the text.
import { type ReactElement } from 'react'

import { Box, IconButton, Tooltip, useTheme } from '@linagora/twake-mui'

import { ScribeBar, type ScribeBarProps } from './ScribeBar'
import { type FormatShortcut, type TextFormat } from './applyFormat'
import { FORMAT_ICONS } from './formatIcons'
import { IS_MAC, type Formatting } from './useFormatting'
import { KEY_STEPS } from '../MessageToolbar/MessageToolbar'
import { EASE_OUT } from '../motion'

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

export function FormatToolbar({
  labels,
  scribe,
  formatting,
  disabled,
  isScribeDisabled
}: {
  labels: FormattingLabels
  scribe?: ScribeProps
  formatting: Formatting
  disabled: boolean
  /** No text to rewrite. */
  isScribeDisabled: boolean
}): ReactElement {
  const theme = useTheme()
  const palette = theme.vars.palette
  const { isScribeOpen, shownFormats, activeFormat, setActiveFormat } =
    formatting
  return (
    <Box
      id={formatting.id}
      sx={{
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
          onToggle={formatting.toggleScribe}
          disabled={disabled || isScribeDisabled}
          isBusy={formatting.isScribeBusy}
          onPick={formatting.pickScribe}
        />
      ) : null}
      <Box
        // The formats fold to the left behind the Scribe: they slide and
        // fade out, and leave the tab order and the accessibility tree.
        // Their column changes width at once: grown back over 200 ms, the
        // formats wrapped one per line and the composer jumped (D506)
        inert={isScribeOpen}
        sx={{
          display: 'grid',
          gridTemplateColumns: isScribeOpen ? '0fr' : '1fr',
          flex: isScribeOpen ? '0 0 auto' : '1 1 auto',
          minWidth: 0,
          opacity: isScribeOpen ? 0 : 1,
          transform: isScribeOpen ? 'translateX(-16px)' : 'none',
          visibility: isScribeOpen ? 'hidden' : 'visible',
          transition: `opacity 200ms ${EASE_OUT}, transform 200ms ${EASE_OUT}, visibility 0s linear ${isScribeOpen ? '200ms' : '0s'}`
        }}
      >
        <Box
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
            display: 'flex',
            // Wrap in a narrow column (beside a call), never widen it
            flexWrap: isScribeOpen ? 'nowrap' : 'wrap',
            alignItems: 'center',
            gap: 0.25,
            minWidth: 0,
            // Clipped only while folded: the focus rings show
            overflow: isScribeOpen ? 'hidden' : 'visible'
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
                      height: 20,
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
                      width: 32,
                      height: 32,
                      color: 'text.secondary'
                    }}
                  >
                    <Glyph width={20} height={20} fill="currentColor" />
                  </IconButton>
                </Tooltip>
              </Box>
            )
          })}
        </Box>
      </Box>
    </Box>
  )
}
