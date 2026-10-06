import { useState, type ReactElement } from 'react'

import { History, Icon } from '@linagora/twake-icons'
import { IconButton, Menu, MenuItem } from '@linagora/twake-mui'

import { useChatApp } from './chatAppContext'
import {
  saveDisplayPreferences,
  useDisplayPreferences,
  type RoomOrder
} from './displayPreferences'
import { useI18n } from './useI18n'

const ORDERS: readonly RoomOrder[] = ['category', 'recent']

/** By category or most recent first: the order of the room list. */
export function RoomOrderMenu(): ReactElement {
  const { t } = useI18n()
  const { app } = useChatApp()
  const { roomOrder } = useDisplayPreferences()
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const label = t('rooms.order')

  return (
    <>
      <IconButton
        size="small"
        aria-label={label}
        title={label}
        aria-haspopup="menu"
        aria-expanded={anchor !== null}
        data-testid="room-order"
        onClick={event => {
          setAnchor(event.currentTarget)
        }}
      >
        <Icon icon={History} size={18} />
      </IconButton>
      <Menu
        anchorEl={anchor}
        open={anchor !== null}
        onClose={() => {
          setAnchor(null)
        }}
      >
        {ORDERS.map(order => (
          <MenuItem
            key={order}
            role="menuitemradio"
            aria-checked={order === roomOrder}
            selected={order === roomOrder}
            data-testid={`room-order-${order}`}
            onClick={() => {
              setAnchor(null)
              saveDisplayPreferences({ roomOrder: order })
              app.trackUiAction({
                name: 'display_setting_changed',
                setting: 'room_order',
                value: order,
                input: 'pointer'
              })
            }}
          >
            {t(`rooms.orderChoice.${order}`)}
          </MenuItem>
        ))}
      </Menu>
    </>
  )
}
