// Local design system: the top of a tab of the left column (Chats, Contacts,
// Activity, Settings, a folder): title, actions, search. One component
// so that switching tabs moves nothing: the title, the buttons and the search
// sit at the same pixels in every tab, in both densities. Candidate for
// twake-ui.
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
  /** After the title (the count of Activity). */
  titleBadge?: ReactNode
  /** Before the title: the way back (a phone, a folder). */
  navigation?: ReactNode
  /** At the right of the title: small `IconAction`s, or a small button. */
  actions?: ReactNode
  /** h1 when the left column is the main view of the tab. */
  level?: 1 | 2
  /** A new value moves the focus to the title (a new view, RGAA 12.x). */
  focusKey?: string
  /**
   * The search field under the title, always of the small size; the chips
   * of a tab follow the header.
   */
  search?: Omit<ComponentProps<typeof SearchField>, 'size'>
  /**
   * Inside the search field, at its right, opposite the magnifier: one small
   * `IconAction` with an icon of 16 px, drawn in the colour of the magnifier.
   */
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
          // That of the header of the room beside it, whatever the row holds
          // (icon buttons, a text button, a badge)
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
          {/* The action sits inside the field, at its right, not beside it
              where it framed the list with the buttons of the title (Swann,
              2026-10-28) */}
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
                  // The colour of the magnifier opposite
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
