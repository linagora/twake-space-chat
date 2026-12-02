// Local design system: no scroll bar at the phone width of the app (below
// 769 px); touch scrolling stays. The theme draws thin bars everywhere
// (`src/app/theme.ts`) and on a phone they only eat room. Give it as the `sx`
// of a scroller, or as an item of its `sx` array. Candidate for twake-ui.
import { type Theme } from '@linagora/twake-mui'

export const noBarOnPhone = (theme: Theme): Record<string, object> => ({
  [theme.breakpoints.down('md')]: {
    scrollbarWidth: 'none',
    '&::-webkit-scrollbar': { display: 'none' }
  }
})
