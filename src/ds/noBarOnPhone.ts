import { type Theme } from '@linagora/twake-mui'

export const noBarOnPhone = (theme: Theme): Record<string, object> => ({
  [theme.breakpoints.down('md')]: {
    scrollbarWidth: 'none',
    '&::-webkit-scrollbar': { display: 'none' }
  }
})
