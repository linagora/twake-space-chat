import { useMediaQuery, useTheme } from '@linagora/twake-mui'

/**
 * The level of the title of a side pane (info, profile, thread): on a phone
 * it is the one pane shown, so its title is the heading of the page.
 */
export function useSidePaneLevel(): 1 | 2 {
  const theme = useTheme()
  return useMediaQuery(theme.breakpoints.down('md')) ? 1 : 2
}
