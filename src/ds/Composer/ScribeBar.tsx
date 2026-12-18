import { useId, useState, type ReactElement, type ReactNode } from 'react'

import { Bottom, Icon } from '@linagora/twake-icons'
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

import { AssistantIcon } from '../AssistantIcon/AssistantIcon'
import { IconAction } from '../IconAction/IconAction'
import { unfolding, useUnfold } from '../motion'
import { rem } from '../rem'
import { SCRIBE_ICON, openedLook, rowButtonSx } from './rowButton'
import { type ComposerLayout } from './types'

type ScribeOption =
  { name: string } | { name: string; options: readonly ScribeOption[] }

export interface ScribeBarProps {
  options: readonly ScribeOption[]
  label: string
  optionsLabel: string
  labelFor: (name: string) => string
  iconFor: (name: string) => ReactNode
  isOpen: boolean
  onToggle: () => void
  disabled: boolean
  isBusy: boolean
  onPick: (prompt: string) => void
  notice?: string
  emptyHint?: string
}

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

export const keepFocus = (event: { preventDefault: () => void }): void => {
  event.preventDefault()
}

export function ScribeToggle({
  label,
  isOpen,
  controls,
  isBusy,
  disabled = false,
  layout = 'new',
  onToggle
}: {
  label: string
  isOpen: boolean
  controls: string
  isBusy: boolean
  disabled?: boolean
  layout?: ComposerLayout
  onToggle: () => void
}): ReactElement {
  const theme = useTheme()
  return (
    <IconAction
      size="small"
      label={label}
      aria-expanded={isOpen}
      aria-controls={isOpen ? controls : undefined}
      data-testid="scribe-toggle"
      disabled={disabled}
      onMouseDown={keepFocus}
      onClick={onToggle}
      sx={{
        ...rowButtonSx,
        color: 'primary.main',
        ...(isOpen && openedLook(theme, layout))
      }}
    >
      {isBusy ? (
        <CircularProgress size={SCRIBE_ICON} data-testid="scribe-busy" />
      ) : (
        <AssistantIcon size={SCRIBE_ICON} isStill={isOpen} />
      )}
    </IconAction>
  )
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
  const optionsId = useId()
  const unfold = useUnfold(isOpen)
  return (
    <>
      <ScribeToggle
        label={label}
        isOpen={isOpen}
        controls={optionsId}
        isBusy={isBusy}
        onToggle={onToggle}
      />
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
