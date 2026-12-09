// Local design system: the Scribe of Twake Assistant in the row under the
// text of the composer. A blue icon beside « + »; a click unfolds its options
// to its right (before « Aa »); an option rewrites the text at once, the icon
// turning while the AI works. Candidate for twake-ui.
import { useId, useState, type ReactElement, type ReactNode } from 'react'

import { Assistant, Bottom, Icon } from '@linagora/twake-icons'
import {
  Box,
  ButtonBase,
  CircularProgress,
  ListItemIcon,
  Menu,
  MenuItem
} from '@linagora/twake-mui'

import { CAN_HOVER } from '@/ds/hover'

import { IconAction } from '../IconAction/IconAction'
import { unfolding, useUnfold } from '../motion'
import { rem } from '../rem'
import { SCRIBE_ICON, rowButtonSx, useRowColor } from './rowButton'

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

// The options, a little smaller than the 32 px buttons of the row; their
// text that of the « chip » of Library Twake (ds/FilterChips): 12 px medium
export const SCRIBE_ITEM = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 0.5,
  height: 24,
  flex: 'none',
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
export const keepFocus = (event: { preventDefault: () => void }): void => {
  event.preventDefault()
}

/**
 * The Scribe of the row: its icon, then, once opened, its options.
 *
 * Used by: ComposerBar.
 */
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
  const optionsId = useId()
  const unfold = useUnfold(isOpen)
  // Blue on a computer, dark like the other icons of the row on a phone
  const color =
    useRowColor() === 'text.primary' ? 'text.primary' : 'primary.main'
  return (
    <>
      <IconAction
        size="small"
        label={label}
        aria-expanded={isOpen}
        aria-controls={isOpen ? optionsId : undefined}
        data-testid="scribe-toggle"
        // Keeps the selection and the focus of the text while clicking
        onMouseDown={keepFocus}
        onClick={onToggle}
        sx={{
          ...rowButtonSx,
          color,
          ...(isOpen && { backgroundColor: 'action.selected' })
        }}
      >
        {isBusy ? (
          <CircularProgress size={SCRIBE_ICON} data-testid="scribe-busy" />
        ) : (
          <Icon icon={Assistant} size={SCRIBE_ICON} />
        )}
      </IconAction>
      {unfold.isMounted ? (
        <ScribeOptions
          unfoldProps={unfold.props}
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
    </>
  )
}

/**
 * What the Scribe offers: on one line, a menu for an option that has some.
 *
 * Used by: ScribeBar, ClassicScribe.
 */
export function ScribeOptions({
  id,
  options,
  optionsLabel,
  labelFor,
  iconFor,
  disabled,
  isBusy,
  onPick,
  notice,
  unfoldProps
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
> & { id: string; unfoldProps?: object }): ReactElement {
  const [menu, setMenu] = useState<{
    anchor: HTMLElement
    options: readonly ScribeOption[]
  } | null>(null)

  return (
    <Box
      {...unfoldProps}
      id={id}
      role="group"
      aria-label={optionsLabel}
      aria-busy={isBusy}
      data-testid="scribe"
      // Unfolds from the icon; a narrow composer scrolls the row sideways
      // rather than growing taller
      sx={{
        ...unfolding,
        display: 'flex',
        alignItems: 'center',
        gap: 0.25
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
          sx={SCRIBE_ITEM}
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
