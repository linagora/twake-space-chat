import { type ReactElement } from 'react'

import {
  Box,
  IconButton,
  Tooltip,
  useTheme,
  type SxProps,
  type Theme
} from '@linagora/twake-mui'

import { type ScribeBarProps } from './ScribeBar'
import { type FormatShortcut, type TextFormat } from './applyFormat'
import { FORMAT_ICONS } from './formatIcons'
import { ROW_ICON, rowButtonSx } from './rowButton'
import { type Formatting } from './useFormatting'
import { KEY_STEPS } from '../MessageToolbar/MessageToolbar'
import { hasCommandModifier } from '../commandModifier'
import { unfolding } from '../motion'
import { IS_MAC } from '../platform'

export interface FormattingLabels {
  label: string
  labelFor: (format: TextFormat) => string
}

export type ScribeProps = Omit<
  ScribeBarProps,
  'isOpen' | 'onToggle' | 'disabled' | 'isBusy' | 'onPick'
>

const DIVIDER_HEIGHT = 20

const UNFOLDED_SX = {
  ...unfolding,
  display: 'flex',
  alignItems: 'center',
  gap: 0.25
} as const

const keyName = (code: string): string => code.replace(/^(Key|Digit)/, '')

function shortcutKeys({ code, shift, alt }: FormatShortcut): string[] {
  return [
    IS_MAC ? '⌘' : 'Ctrl',
    ...(alt ? [IS_MAC ? '⌥' : 'Alt'] : []),
    ...(shift ? [IS_MAC ? '⇧' : 'Shift'] : []),
    keyName(code)
  ]
}

const ariaShortcut = ({ code, shift, alt }: FormatShortcut): string =>
  [
    IS_MAC ? 'Meta' : 'Control',
    ...(alt ? ['Alt'] : []),
    ...(shift ? ['Shift'] : []),
    keyName(code)
  ].join('+')

export function FormatToolbar({
  labels,
  formatting,
  disabled,
  unfoldProps,
  rootSx = UNFOLDED_SX
}: {
  unfoldProps?: object
  rootSx?: SxProps<Theme>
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
        if (!step || hasCommandModifier(event)) return
        event.preventDefault()
        const next = step(activeFormat, shownFormats.length)
        setActiveFormat(next)
        event.currentTarget.querySelectorAll('button')[next]?.focus()
      }}
      sx={rootSx}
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
                  height: DIVIDER_HEIGHT,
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
                onMouseDown={event => {
                  event.preventDefault()
                }}
                onFocus={() => {
                  setActiveFormat(index)
                }}
                onClick={() => {
                  formatting.format(each, 'pointer')
                }}
                sx={{ ...rowButtonSx, color: 'text.secondary' }}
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
