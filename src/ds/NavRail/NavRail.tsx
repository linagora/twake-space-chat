// Local design system: the rail of the Twake Chat frame, left of the room
// list: the icon above its label, the current item on a light blue pill, the
// account at the bottom. An item without an action is shown disabled, never
// hidden. The landmark around it belongs to ChatShell. Candidate for twake-ui.
import { type MouseEvent, type ReactElement, type ReactNode } from 'react'

import { Box, ButtonBase, Typography, useTheme } from '@linagora/twake-mui'

export interface NavRailItem {
  key: string
  icon: ReactNode
  label: string
  /** The section on screen: on the pill, `aria-current="page"`. */
  isSelected?: boolean
  /** Absent: the item is disabled. */
  onClick?: (event: MouseEvent<HTMLElement>) => void
  'data-testid'?: string
}

export function NavRail({
  items,
  footer
}: {
  items: readonly NavRailItem[]
  /** At the bottom: the account. */
  footer?: ReactNode
}): ReactElement {
  // CSS variables: the colours follow the light or dark scheme
  const palette = useTheme().vars.palette
  return (
    <Box
      sx={{
        width: 80,
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        paddingY: 1
      }}
    >
      <Box
        component="ul"
        sx={{
          listStyle: 'none',
          margin: 0,
          padding: 0,
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          gap: 1
        }}
      >
        {items.map(item => (
          <li key={item.key}>
            <ButtonBase
              data-testid={item['data-testid']}
              disabled={!item.onClick}
              onClick={item.onClick}
              aria-current={item.isSelected ? 'page' : undefined}
              sx={{
                width: 72,
                paddingY: 0.5,
                flexDirection: 'column',
                gap: 0.5,
                borderRadius: 2,
                color: item.isSelected
                  ? palette.primary.main
                  : palette.text.primary,
                '&.Mui-disabled': { color: palette.text.disabled },
                '&.Mui-focusVisible': { outline: 2, outlineOffset: 2 },
                '&:hover > span:first-of-type': {
                  backgroundColor: item.isSelected
                    ? undefined
                    : palette.action.hover
                }
              }}
            >
              <Box
                component="span"
                sx={{
                  width: 56,
                  height: 32,
                  borderRadius: '12px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: item.isSelected
                    ? `rgba(${palette.primary.mainChannel} / 0.16)`
                    : undefined
                }}
              >
                {item.icon}
              </Box>
              <Typography
                variant="caption"
                // On two lines between words rather than cut, when the
                // reader widens the spacing of the text (WCAG 1.4.12); never
                // inside a word (« Discussion » then « s »)
                sx={{
                  maxWidth: '100%',
                  color: 'inherit',
                  textAlign: 'center',
                  letterSpacing: 0,
                  overflowWrap: 'normal',
                  wordBreak: 'keep-all'
                }}
              >
                {item.label}
              </Typography>
            </ButtonBase>
          </li>
        ))}
      </Box>
      {footer}
    </Box>
  )
}
