// Local design system: one field of the card of a task, « Section  In
// progress »: its label and its value, and where the reader may change it a
// button that opens a menu of choices. Candidate for twake-ui.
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

/** The menu of an editable field. */
export interface TaskFieldMenu {
  /** The name of the menu, for a screen reader (« Section »). */
  title: string
  /** Several choices may be ticked: the menu stays open on a pick. */
  isMultiple: boolean
  /** The choices; null while they are being loaded. */
  choices: { id: string; label: string; isChecked: boolean }[] | null
  loadingLabel: string
  /**
   * Asked when the menu opens, to load the choices; a rejection closes the
   * menu (the screen tells why).
   */
  onOpen: () => Promise<unknown>
  onPick: (id: string) => void
}

export interface TaskFieldProps {
  /** Prefix of the test ids of the field. */
  testId: string
  label: string
  value: string
  /** Absent: the value is shown as text. */
  menu?: TaskFieldMenu
}

const ROW_HEIGHT = 32

/**
 * A label and its value on one line, the same height whatever the value, so
 * that nothing moves when a value changes or a menu opens.
 *
 * How it works: with a `menu` the line is a button (`aria-haspopup`) that
 * opens the standard `Menu` of twake-mui (modal) under it, which traps the
 * focus, closes on Escape or a click away and gives the focus back to the
 * button. Without, the same line is text.
 *
 * Used by: TaskCard.
 */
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
          // Safari gives a button no focus on a click: the menu would return
          // it to nothing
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
      {/* The standard modal menu: its own focus trap, Escape (which the
          handlers around do not see: `isFreeEscape` skips a menu) and focus
          return to the button. An Assignees pick keeps it open. */}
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
