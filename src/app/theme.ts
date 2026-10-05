import { type ThemeOptions } from '@mui/material/styles'

/**
 * Colours of twake-mui that fail the contrast of RGAA / WCAG 2.1 AA (4.5:1 for
 * text), measured by axe in the e2e tests: the brand blue #0a84ff (3.6:1 on
 * white, and white on it), the secondary text (3.5:1), the error red, the
 * success green and the warning orange. Darker shades of the same hues that
 * pass on white and on the light greys replace them (DECISION.md D23); to
 * move into twake-mui.
 *
 * With « reduce motion », transitions and animations are cut to nothing
 * (RGAA 13.8).
 */
export const ACCESSIBLE_THEME: Partial<ThemeOptions> = {
  components: {
    MuiCssBaseline: {
      styleOverrides: {
        '@media (prefers-reduced-motion: reduce)': {
          '*, *::before, *::after': {
            animationDuration: '0.01ms !important',
            animationIterationCount: '1 !important',
            transitionDuration: '0.01ms !important',
            scrollBehavior: 'auto !important'
          }
        }
      }
    }
  },
  colorSchemes: {
    light: {
      palette: {
        primary: { main: '#006bd8', dark: '#0157ad' },
        error: { main: '#d32c3c', dark: '#b52c39' },
        success: { main: '#137336', dark: '#0e5a2a' },
        warning: { main: '#94501a', dark: '#7a4215' },
        text: { secondary: '#5d5e61' }
      }
    },
    dark: {
      palette: {
        // Lighter on the dark greys; « dark » is the shade for text, so it is
        // the lightest here; dark text on the light blue of a button
        primary: { main: '#9ccdff', dark: '#bfdfff', contrastText: '#082139' },
        error: { main: '#ffadb5', contrastText: '#3b0a10' },
        success: { main: '#97eca1', contrastText: '#08250b' },
        warning: { main: '#ffd54f', contrastText: '#281c07' },
        text: { secondary: '#d0d1d2' }
      }
    }
  }
}
