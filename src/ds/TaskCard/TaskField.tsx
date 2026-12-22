import { useState, type ReactElement } from 'react'

import { Icon } from '@linagora/twake-icons'
import {
  Box,
  ButtonBase,
  CircularProgress,
  Menu,
  Typography
} from '@linagora/twake-mui'

import { MenuRadio } from '@/ds/MenuRadio/MenuRadio'
import { CANNOT_HOVER } from '@/ds/hover'
import { ExpandMore } from '@/ds/icons'

export interface TaskFieldMenu {
  title: string
  isMultiple: boolean
  choices: { id: string; label: string; isChecked: boolean }[] | null
  loadingLabel: string
  onOpen: () => Promise<unknown>
  onPick: (id: string) => void
}

export interface TaskFieldProps {
  testId: string
  label: string
  value: string
  menu?: TaskFieldMenu
}

const ROW_HEIGHT = 32

export function TaskField({
  testId,
  label,
  value,
  menu
}: TaskFieldProps): ReactElement {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const line = (
    <>
      <Typography
        variant="caption"
        noWrap
        sx={theme => ({
          textAlign: 'left',
          color: theme.vars.palette.text.secondary
        })}
      >
        {label}
      </Typography>
      <Typography
        variant="body2"
        component="span"
        noWrap
        sx={{ minWidth: 0, textAlign: 'left' }}
      >
        {value}
      </Typography>
    </>
  )
  if (!menu)
    return (
      <Box
        data-testid={testId}
        sx={{
          display: 'grid',
          gridColumn: '1 / -1',
          gridTemplateColumns: 'subgrid',
          alignItems: 'center',
          minHeight: 24
        }}
      >
        {line}
      </Box>
    )
  const close = (): void => {
    setAnchor(null)
  }
  return (
    <>
      <ButtonBase
        data-testid={testId}
        aria-haspopup="menu"
        aria-expanded={anchor !== null}
        aria-label={`${label}: ${value}`}
        onClick={event => {
          const button = event.currentTarget
          button.focus()
          setAnchor(button)
          menu.onOpen().catch(close)
        }}
        sx={theme => ({
          display: 'grid',
          gridColumn: '1 / -1',
          gridTemplateColumns: 'subgrid',
          alignItems: 'center',
          px: 1.25,
          minHeight: ROW_HEIGHT,
          borderRadius: '8px',
          border: 1,
          borderColor: 'divider',
          '&:hover': {
            backgroundColor: theme.vars.palette.action.hover,
            [CANNOT_HOVER]: { backgroundColor: 'transparent' }
          }
        })}
      >
        {line}
        <Icon icon={ExpandMore} size={16} />
      </ButtonBase>
      <Menu
        open={anchor !== null}
        anchorEl={anchor}
        onClose={close}
        slotProps={{
          paper: {
            sx: {
              minWidth: anchor?.clientWidth,
              maxWidth: 'calc(100vw - 16px)',
              maxHeight: 320
            }
          },
          list: { 'aria-label': menu.title, 'aria-busy': menu.choices === null }
        }}
      >
        {menu.choices === null ? (
          <Box
            role="presentation"
            sx={{ display: 'flex', alignItems: 'center', gap: 1, p: 1.5 }}
          >
            <CircularProgress size={16} />
            <Typography
              variant="body2"
              sx={theme => ({ color: theme.vars.palette.text.secondary })}
            >
              {menu.loadingLabel}
            </Typography>
          </Box>
        ) : (
          menu.choices.map(choice => (
            <MenuRadio
              key={choice.id}
              data-testid={`${testId}-choice`}
              label={choice.label}
              isChecked={choice.isChecked}
              isMultiple={menu.isMultiple}
              onClick={() => {
                menu.onPick(choice.id)
                if (!menu.isMultiple) close()
              }}
            />
          ))
        )}
      </Menu>
    </>
  )
}
