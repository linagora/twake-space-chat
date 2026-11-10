// Local design system: the bar at the bottom of the left column of the Twake
// Chat frame, under the list, as the « bottom nav » of Library Twake: the
// icon above its label, the current item on a grey pill with its filled
// icon, in the grey of the others (D615), a blue badge for what waits, in a
// ring of the page. An item without an action is shown disabled, never
// hidden. The landmark around it belongs to ChatShell.
// Candidate for twake-ui.
import { type MouseEvent, type ReactElement, type ReactNode } from 'react'

import { Box, ButtonBase, Typography, useTheme } from '@linagora/twake-mui'

import { CAN_HOVER } from '@/ds/hover'
import { rem } from '@/ds/rem'

import { UnreadBadge } from '../RoomRow/RoomRow'

export interface BottomNavItem {
  key: string
  icon: ReactNode
  /** The icon of the current item, its filled form; `icon` without (D615). */
  selectedIcon?: ReactNode
  label: string
  /** The section on screen: on the pill, `aria-current="page"`. */
  isSelected?: boolean
  /** What waits there; nothing is drawn at 0. `isAlert`: red, it targets the user. */
  badge?: { count: number; label: string; isAlert?: boolean }
  /** Absent: the item is disabled. */
  onClick?: (event: MouseEvent<HTMLElement>) => void
  'data-testid'?: string
}

export function BottomNav({
  items
}: {
  items: readonly BottomNavItem[]
}): ReactElement {
  // CSS variables: the colours follow the light or dark scheme
  const palette = useTheme().vars.palette
  return (
    <Box
      component="ul"
      sx={{
        listStyle: 'none',
        margin: 0,
        padding: 0,
        paddingTop: 1,
        // Clear of the home indicator and of the rounded corners of a phone
        // (viewport-fit=cover, D634); 0 elsewhere
        paddingBottom: 'calc(8px + env(safe-area-inset-bottom, 0px))',
        paddingLeft: 'env(safe-area-inset-left, 0px)',
        paddingRight: 'env(safe-area-inset-right, 0px)',
        display: 'flex'
      }}
    >
      {items.map(item => (
        <Box component="li" key={item.key} sx={{ flex: 1, minWidth: 0 }}>
          <ButtonBase
            data-testid={item['data-testid']}
            disabled={!item.onClick}
            onClick={item.onClick}
            aria-current={item.isSelected ? 'page' : undefined}
            sx={{
              width: '100%',
              paddingY: 0.5,
              flexDirection: 'column',
              gap: 0.5,
              borderRadius: 2,
              // The same grey selected or not: the pill and the filled icon
              // tell the current one (D615)
              color: palette.text.secondary,
              '&.Mui-disabled': { color: palette.text.disabled },
              '&.Mui-focusVisible': { outline: 2, outlineOffset: -2 },
              [CAN_HOVER]: {
                '&:hover > span:first-of-type': {
                  backgroundColor: item.isSelected
                    ? undefined
                    : palette.action.hover
                }
              }
            }}
          >
            <Box
              component="span"
              sx={{
                position: 'relative',
                width: 44,
                height: 28,
                borderRadius: '14px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                '& svg': { width: 20, height: 20 },
                backgroundColor: item.isSelected
                  ? palette.action.selected
                  : undefined
              }}
            >
              {item.isSelected ? (item.selectedIcon ?? item.icon) : item.icon}
              {item.badge && item.badge.count > 0 ? (
                <Box
                  component="span"
                  // A 2 px ring of the page parts the pill from the icon;
                  // `flex` makes the span as tall as the pill, the radius is
                  // the pill's
                  sx={{
                    position: 'absolute',
                    top: -6,
                    left: 32,
                    display: 'flex',
                    borderRadius: 8,
                    boxShadow: `0 0 0 2px ${palette.background.paper}`
                  }}
                >
                  <UnreadBadge
                    count={item.badge.count}
                    hasMention={false}
                    isAlert={item.badge.isAlert ?? false}
                    label={item.badge.label}
                  />
                </Box>
              ) : null}
            </Box>
            <Typography
              variant="caption"
              // Between words rather than cut, when the reader widens the
              // spacing of the text (WCAG 1.4.12)
              sx={{
                maxWidth: '100%',
                color: 'inherit',
                textAlign: 'center',
                fontSize: rem(11),
                lineHeight: rem(16),
                letterSpacing: '0.5px',
                overflowWrap: 'normal',
                wordBreak: 'keep-all'
              }}
            >
              {item.label}
            </Typography>
          </ButtonBase>
        </Box>
      ))}
    </Box>
  )
}
