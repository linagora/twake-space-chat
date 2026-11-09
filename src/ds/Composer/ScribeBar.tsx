// Local design system: the Scribe of Twake Assistant at the left of the
// formatting toolbar (D53). A chip « Scribe »; a click folds the formats
// away and unfolds its options in their place; an option rewrites the text
// at once, the chip turning while the AI works. Candidate for twake-ui.
import { useId, useState, type ReactElement, type ReactNode } from 'react'

import { Assistant, Bottom, Icon } from '@linagora/twake-icons'
import {
  Box,
  ButtonBase,
  CircularProgress,
  ListItemIcon,
  Menu,
  MenuItem,
  useTheme
} from '@linagora/twake-mui'

import { CAN_HOVER } from '@/ds/hover'

import { IconAction } from '../IconAction/IconAction'
import { arriving } from '../motion'
import { rem } from '../rem'

/** An option of the scribe: a prompt, or a menu of prompts. */
type ScribeOption =
  { name: string } | { name: string; options: readonly ScribeOption[] }

export interface ScribeBarProps {
  /** The options in order; a prompt, or a menu of them. */
  options: readonly ScribeOption[]
  /** « Scribe ». */
  label: string
  /** Names the options for screen readers: « Scribe options ». */
  optionsLabel: string
  labelFor: (name: string) => string
  /** The icon of an option in a menu. */
  iconFor: (name: string) => ReactNode
  isOpen: boolean
  onToggle: () => void
  /** No text to work on, or the composer is disabled. */
  disabled: boolean
  /** The AI works on the text: the options wait. */
  isBusy: boolean
  onPick: (prompt: string) => void
  /** A grey line after the options, e.g. where the text goes (D215). */
  notice?: string
}

// The chip and its options, as tall as the format buttons (32 px); their
// text that of the « chip » of Library Twake (ds/FilterChips): 12 px medium
const item = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 0.5,
  height: 28,
  px: 1,
  borderRadius: '14px',
  fontSize: rem(12),
  fontWeight: 500,
  letterSpacing: '0.5px',
  whiteSpace: 'nowrap',
  color: 'text.secondary',
  [CAN_HOVER]: { '&:hover': { backgroundColor: 'action.hover' } },
  '&.Mui-disabled': { color: 'text.disabled' }
} as const

// Keeps the selection of the text while clicking
const keepFocus = (event: { preventDefault: () => void }): void => {
  event.preventDefault()
}

export function ScribeBar({
  options,
  label,
  optionsLabel,
  labelFor,
  iconFor,
  isOpen,
  onToggle,
  disabled,
  isBusy,
  onPick,
  notice
}: ScribeBarProps): ReactElement {
  const theme = useTheme()
  const optionsId = useId()

  return (
    <Box
      data-testid="scribe"
      aria-busy={isBusy}
      sx={{
        display: 'flex',
        alignItems: 'center',
        // One line, always: wrapped while the formats fold, the options made
        // the composer taller for a moment and the whole page jumped
        flexWrap: 'nowrap',
        minWidth: 0,
        // Closed, the chip keeps its width and the formats wrap beside it:
        // shrunk, it overflowed over them in a narrow column
        flexShrink: isOpen ? 1 : 0,
        gap: 0.25,
        borderRadius: '16px',
        p: '2px',
        backgroundColor: isOpen
          ? theme.alpha(theme.vars.palette.primary.main, 0.08)
          : undefined
      }}
    >
      <ButtonBase
        aria-expanded={isOpen}
        aria-controls={isOpen ? optionsId : undefined}
        data-testid="scribe-toggle"
        onMouseDown={keepFocus}
        onClick={onToggle}
        sx={{
          ...item,
          border: 1,
          borderColor: 'divider',
          color: 'primary.main'
        }}
      >
        {isBusy ? (
          <CircularProgress
            size={14}
            // As wide as the icon (16 px): the chip keeps its width
            sx={{ m: '1px' }}
            data-testid="scribe-busy"
          />
        ) : (
          <Icon icon={Assistant} size={16} />
        )}
        {label}
      </ButtonBase>
      {isOpen ? (
        <ScribeOptions
          id={optionsId}
          options={options}
          optionsLabel={optionsLabel}
          labelFor={labelFor}
          iconFor={iconFor}
          disabled={disabled}
          isBusy={isBusy}
          onPick={onPick}
          notice={notice}
        />
      ) : null}
    </Box>
  )
}

/** The Scribe on a phone: an icon beside the text (D564). */
export function ScribeIcon({
  label,
  isOpen,
  isBusy,
  onToggle,
  optionsId
}: Pick<ScribeBarProps, 'label' | 'isOpen' | 'isBusy' | 'onToggle'> & {
  optionsId: string
}): ReactElement {
  return (
    <IconAction
      size="small"
      label={label}
      aria-expanded={isOpen}
      aria-controls={isOpen ? optionsId : undefined}
      data-testid="scribe-toggle"
      onMouseDown={keepFocus}
      onClick={onToggle}
      sx={{ color: 'primary.main' }}
    >
      {isBusy ? (
        <CircularProgress size={20} data-testid="scribe-busy" />
      ) : (
        <Icon icon={Assistant} size={24} />
      )}
    </IconAction>
  )
}

/** What the Scribe offers: on one line, a menu for an option that has some. */
export function ScribeOptions({
  id,
  options,
  optionsLabel,
  labelFor,
  iconFor,
  disabled,
  isBusy,
  onPick,
  notice
}: Pick<
  ScribeBarProps,
  | 'options'
  | 'optionsLabel'
  | 'labelFor'
  | 'iconFor'
  | 'disabled'
  | 'isBusy'
  | 'onPick'
  | 'notice'
> & { id: string }): ReactElement {
  const [menu, setMenu] = useState<{
    anchor: HTMLElement
    options: readonly ScribeOption[]
  } | null>(null)

  return (
    <Box
      id={id}
      role="group"
      aria-label={optionsLabel}
      // Unfolds from the chip
      sx={{
        ...arriving('translateX(-16px)', 200),
        display: 'flex',
        flexWrap: 'nowrap',
        alignItems: 'center',
        gap: 0.25,
        // A narrow composer scrolls them sideways (the focus brings each
        // into view) rather than growing taller
        minWidth: 0,
        overflowX: 'auto',
        scrollbarWidth: 'none'
      }}
    >
      {options.map(option => (
        <ButtonBase
          key={option.name}
          disabled={disabled || isBusy}
          data-testid={`scribe-${option.name}`}
          aria-haspopup={'options' in option ? 'menu' : undefined}
          onMouseDown={keepFocus}
          onClick={event => {
            if ('options' in option) {
              setMenu({
                anchor: event.currentTarget,
                options: option.options
              })
            } else {
              onPick(option.name)
            }
          }}
          sx={item}
        >
          {labelFor(option.name)}
          {'options' in option ? <Icon icon={Bottom} size={14} /> : null}
        </ButtonBase>
      ))}
      {notice ? (
        <Box
          component="span"
          sx={{
            typography: 'caption',
            color: 'text.secondary',
            whiteSpace: 'nowrap',
            px: 1
          }}
        >
          {notice}
        </Box>
      ) : null}
      <Menu
        anchorEl={menu?.anchor}
        open={menu !== null}
        anchorOrigin={{ vertical: 'top', horizontal: 'left' }}
        transformOrigin={{ vertical: 'bottom', horizontal: 'left' }}
        onClose={() => {
          setMenu(null)
        }}
      >
        {menu?.options.map(option => (
          <MenuItem
            key={option.name}
            data-testid={`scribe-${option.name}`}
            onClick={() => {
              setMenu(null)
              if (!('options' in option)) onPick(option.name)
            }}
          >
            <ListItemIcon>{iconFor(option.name)}</ListItemIcon>
            {labelFor(option.name)}
          </MenuItem>
        ))}
      </Menu>
    </Box>
  )
}
