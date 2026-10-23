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
import { SearchField } from '@/ds/SearchField/SearchField'

/**
 * The height of the title row: the same whatever it holds (icon buttons, a
 * text button, a badge), and that of the header of the room beside it.
 */
const ROW_HEIGHT = { comfortable: 56, compact: 48 } as const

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
}

export function SidebarHeader({
  title,
  titleBadge,
  navigation,
  actions,
  level = 1,
  focusKey,
  search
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
          height: ROW_HEIGHT[isDense ? 'compact' : 'comfortable']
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
          <SearchField {...search} size="small" />
        </Box>
      ) : null}
    </Box>
  )
}
