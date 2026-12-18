import {
  useEffect,
  useRef,
  type ComponentProps,
  type ReactElement,
  type ReactNode
} from 'react'

import { Box, Typography } from '@linagora/twake-mui'

import { useDense } from '@/ds/Density/Density'
import { PANE_HEADER_HEIGHT } from '@/ds/PaneHeader/PaneHeader'
import { SearchField } from '@/ds/SearchField/SearchField'

export interface SidebarHeaderProps {
  title: string
  titleBadge?: ReactNode
  navigation?: ReactNode
  actions?: ReactNode
  level?: 1 | 2
  focusKey?: string
  search?: Omit<ComponentProps<typeof SearchField>, 'size'>
  searchAction?: ReactNode
}

export function SidebarHeader({
  title,
  titleBadge,
  navigation,
  actions,
  level = 1,
  focusKey,
  search,
  searchAction
}: SidebarHeaderProps): ReactElement {
  const heading = useRef<HTMLHeadingElement>(null)
  const isDense = useDense()
  useEffect(() => {
    if (focusKey !== undefined) heading.current?.focus({ preventScroll: true })
  }, [focusKey])

  return (
    <Box data-testid="sidebar-header" sx={{ flexShrink: 0 }}>
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          gap: 1,
          px: 2,
          height: PANE_HEADER_HEIGHT[isDense ? 'compact' : 'comfortable']
        }}
      >
        {navigation}
        <Box
          sx={{
            flex: 1,
            minWidth: 0,
            display: 'flex',
            alignItems: 'center',
            gap: 0.75
          }}
        >
          <Typography
            variant="h4"
            component={level === 1 ? 'h1' : 'h2'}
            noWrap
            ref={heading}
            data-testid="sidebar-title"
            tabIndex={focusKey === undefined ? undefined : -1}
            sx={{ '&:focus': { outline: 'none' }, minWidth: 0 }}
          >
            {title}
          </Typography>
          {titleBadge}
        </Box>
        {actions}
      </Box>
      {search ? (
        <Box data-testid="sidebar-search" sx={{ px: 2, py: 0.5 }}>
          <Box
            sx={{
              position: 'relative',
              ...(searchAction && { '& .MuiPaper-root': { pr: 5 } })
            }}
          >
            <SearchField {...search} size="small" />
            {searchAction ? (
              <Box
                sx={{
                  position: 'absolute',
                  right: 4,
                  top: 0,
                  bottom: 0,
                  display: 'flex',
                  alignItems: 'center',
                  color: 'text.secondary',
                  '& .MuiIconButton-root': { color: 'inherit' }
                }}
              >
                {searchAction}
              </Box>
            ) : null}
          </Box>
        </Box>
      ) : null}
    </Box>
  )
}
