// The formatting toolbar of the composer, as in Slack: a tab on the edge of
// the field that unfolds the bar of formats (and the Scribe) over the text.
import { type ReactElement } from 'react'

import { Icon } from '@linagora/twake-icons'
import { Box, IconButton, Tooltip, useTheme } from '@linagora/twake-mui'

import { IconAction } from '@/ds/IconAction/IconAction'

import { ScribeBar, type ScribeBarProps } from './ScribeBar'
import { type FormatShortcut, type TextFormat } from './applyFormat'
import { FORMAT_ICONS } from './formatIcons'
import { IS_MAC, type Formatting } from './useFormatting'
import { KEY_STEPS } from '../MessageToolbar/MessageToolbar'
import { ExpandMore } from '../icons'
import { arriving, EASE_OUT } from '../motion'

/** What the toolbar says; the `formatting` prop of the composer. */
export interface FormattingLabels {
  /** Names the toolbar: « Formatting ». */
  label: string
  labelFor: (format: TextFormat) => string
  /** The arrow that unfolds the formats beyond the main ones. */
  moreLabel: string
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
 * A tab that sticks out of the edge, as on a folder: its arrow unfolds the
 * formats over the text.
 */
export function FormatTab({
  label,
  formatting,
  edge
}: {
  label: string
  formatting: Formatting
  /** The colour of the edge of the field, which the tab continues. */
  edge: string
}): ReactElement {
  const { isOpen } = formatting
  return (
    <Box
      sx={{
        position: 'absolute',
        bottom: '100%',
        // Past the round corner of the field
        left: 24,
        zIndex: 1,
        // No line box under the button: the tab sits on the edge
        display: 'flex'
      }}
    >
      <IconAction
        size="small"
        label={label}
        aria-expanded={isOpen}
        aria-controls={isOpen ? formatting.id : undefined}
        data-testid="composer-formatting-toggle"
        onClick={formatting.toggle}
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
            transform: isOpen ? 'none' : 'rotate(180deg)',
            transition: `transform 200ms ${EASE_OUT}`
          }
        }}
      >
        <Icon icon={ExpandMore} size={20} />
      </IconAction>
    </Box>
  )
}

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
  const {
    isScribeOpen,
    hasAllFormats,
    shownFormats,
    activeFormat,
    setActiveFormat
  } = formatting
  return (
    <Box
      id={formatting.id}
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
          onToggle={formatting.toggleScribe}
          disabled={disabled || isScribeDisabled}
          isBusy={formatting.isScribeBusy}
          onPick={formatting.pickScribe}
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
          aria-label={labels.label}
          data-testid="composer-formatting"
          onKeyDown={event => {
            const step = KEY_STEPS[event.key]
            if (!step) return
            event.preventDefault()
            const next = step(activeFormat, shownFormats.length)
            setActiveFormat(next)
            formatting.buttons.current[next]?.focus()
          }}
          sx={{
            display: 'flex',
            // One line with the main formats; all of them wrap in a
            // narrow column (beside a call), never widen it
            flexWrap: hasAllFormats && !isScribeOpen ? 'wrap' : 'nowrap',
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
                    ref={(element: HTMLButtonElement | null) => {
                      formatting.buttons.current[index] = element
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
      {isScribeOpen ? null : (
        <IconAction
          size="small"
          label={labels.moreLabel}
          aria-expanded={hasAllFormats}
          data-testid="composer-formatting-more"
          onMouseDown={event => {
            event.preventDefault()
          }}
          onClick={formatting.toggleAllFormats}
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
  )
}
