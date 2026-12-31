import { useState, type ReactElement } from 'react'

import { Burger, Icon } from '@linagora/twake-icons'
import {
  Badge,
  ListItemIcon,
  ListItemText,
  Menu,
  MenuItem
} from '@linagora/twake-mui'

import { useDense } from '@/ds/Density/Density'
import { IconAction } from '@/ds/IconAction/IconAction'
import { UnreadBadge } from '@/ds/RoomRow/RoomRow'

import { useI18n } from './useI18n'
import { useSections } from './useSections'

export function SectionsMenu(): ReactElement {
  const { t } = useI18n()
  const isDense = useDense()
  const sections = useSections()
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const close = (): void => {
    setAnchor(null)
  }
  const waiting = sections.flatMap(({ isSelected, badge }) =>
    !isSelected && badge && badge.count > 0 ? [badge.label] : []
  )
  return (
    <>
      <IconAction
        size="small"
        label={[t('frame.rail'), ...waiting].join(' · ')}
        aria-haspopup="menu"
        aria-expanded={anchor !== null}
        data-testid="sections-menu"
        onClick={event => {
          setAnchor(event.currentTarget)
        }}
      >
        <Badge
          variant="dot"
          color="primary"
          overlap="circular"
          invisible={waiting.length === 0}
        >
          <Icon icon={Burger} />
        </Badge>
      </IconAction>
      <Menu anchorEl={anchor} open={anchor !== null} onClose={close}>
        {sections.map(({ key, isSelected, badge, ...section }) => (
          <MenuItem
            key={key}
            dense={isDense}
            selected={isSelected}
            aria-current={isSelected ? 'page' : undefined}
            data-testid={section['data-testid']}
            onClick={event => {
              close()
              section.onClick?.(event)
            }}
          >
            <ListItemIcon>
              {isSelected ? section.selectedIcon : section.icon}
            </ListItemIcon>
            <ListItemText primary={section.label} />
            {badge && badge.count > 0 ? (
              <UnreadBadge
                count={badge.count}
                hasMention={false}
                isAlert={badge.isAlert ?? false}
                label={badge.label}
              />
            ) : null}
          </MenuItem>
        ))}
      </Menu>
    </>
  )
}
