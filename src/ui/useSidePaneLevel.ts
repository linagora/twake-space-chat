import { useMediaQuery, useTheme } from '@linagora/twake-mui'

export function useSidePaneLevel(): 1 | 2 {
  const theme = useTheme()
  return useMediaQuery(theme.breakpoints.down('md')) ? 1 : 2
}
