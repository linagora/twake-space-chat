import { type ReactElement, type ReactNode } from 'react'

import { Icon, Right } from '@linagora/twake-icons'
import {
  Box,
  List,
  ListItem,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Typography,
  useTheme
} from '@linagora/twake-mui'

import { useDense } from '@/ds/Density/Density'
import { SidebarHeader } from '@/ds/SidebarHeader/SidebarHeader'
import { CAN_HOVER } from '@/ds/hover'

interface SettingsSection {
  id: string
  label: string
  icon: ReactNode
  'data-testid'?: string
}

export interface SettingsListProps {
  title: string
  navigation?: ReactNode
  profile: { avatar: ReactNode; name: string; id: string }
  sections: readonly SettingsSection[]
  selectedId: string | null
  onSelect: (id: string) => void
  onOpenProfile: () => void
  isProfileSelected?: boolean
  signOutLabel: string
  signOutIcon: ReactNode
  onSignOut: () => void
}

export function SettingsList({
  title,
  navigation,
  profile,
  sections,
  selectedId,
  onSelect,
  onOpenProfile,
  isProfileSelected = false,
  signOutLabel,
  signOutIcon,
  onSignOut
}: SettingsListProps): ReactElement {
  const theme = useTheme()
  const isDense = useDense()
  const palette = theme.vars.palette
  const row = {
    gap: 2,
    mx: 1,
    borderRadius: '4px',
    minHeight: isDense ? 40 : 56,
    ...(isDense && { py: 0.5 })
  } as const
  const selectable = {
    [CAN_HOVER]: { '&:hover': { backgroundColor: palette.action.hover } },
    // eslint-disable-next-line no-restricted-syntax -- harmless: the selected row has the same colour with or without a hover
    '&.Mui-selected, &.Mui-selected:hover': {
      backgroundColor: palette.action.selected,
      color: palette.primary.main
    }
  }

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', minHeight: 0 }}>
      <SidebarHeader navigation={navigation} title={title} level={2} />
      <ListItemButton
        data-testid="settings-profile"
        selected={isProfileSelected}
        aria-current={isProfileSelected ? 'page' : undefined}
        onClick={onOpenProfile}
        sx={{
          ...row,
          minHeight: undefined,
          py: isDense ? 1 : 2,
          ...selectable
        }}
      >
        {profile.avatar}
        <Box sx={{ minWidth: 0, flexGrow: 1 }}>
          <Typography variant="subtitle1" component="p" noWrap>
            {profile.name}
          </Typography>
          <Typography
            variant="caption"
            component="p"
            noWrap
            sx={{ color: palette.text.secondary }}
          >
            {profile.id}
          </Typography>
        </Box>
        <Box
          component="span"
          aria-hidden
          sx={{ display: 'inline-flex', color: palette.action.active }}
        >
          <Icon icon={Right} />
        </Box>
      </ListItemButton>
      <List disablePadding>
        {sections.map(section => {
          const isSelected = section.id === selectedId
          return (
            <ListItem key={section.id} disablePadding>
              <ListItemButton
                selected={isSelected}
                aria-current={isSelected ? 'page' : undefined}
                data-testid={section['data-testid']}
                onClick={() => {
                  onSelect(section.id)
                }}
                sx={{ ...row, ...selectable }}
              >
                <ListItemIcon
                  sx={{
                    minWidth: 0,
                    color: isSelected
                      ? palette.primary.main
                      : palette.text.secondary
                  }}
                >
                  {section.icon}
                </ListItemIcon>
                <ListItemText primary={section.label} />
                <Box
                  component="span"
                  aria-hidden
                  sx={{ display: 'inline-flex', color: palette.action.active }}
                >
                  <Icon icon={Right} />
                </Box>
              </ListItemButton>
            </ListItem>
          )
        })}
      </List>
      <ListItemButton
        data-testid="settings-sign-out"
        onClick={onSignOut}
        sx={{ ...row, flexGrow: 0, color: palette.error.main }}
      >
        <ListItemIcon sx={{ minWidth: 0, color: 'inherit' }}>
          {signOutIcon}
        </ListItemIcon>
        <ListItemText primary={signOutLabel} />
      </ListItemButton>
    </Box>
  )
}
