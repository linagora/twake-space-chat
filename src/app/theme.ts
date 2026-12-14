import { type ThemeOptions } from '@mui/material/styles'

const V = '--twake-palette-'
const HC_EDGE = `1px solid var(${V}divider)`
// The state marks of the high-contrast mode: a 2 px inset ring in primary
const HC_CURRENT = `inset 0 0 0 2px var(${V}primary-main)`

/** The high-contrast palette (#724): measured in `theme.spec.ts`, >= 7:1. */
export const HIGH_CONTRAST_LIGHT: Record<string, string> = {
  'text-primary': '#1A1A1C',
  'text-secondary': '#4A4A4F',
  'text-icon': '#4A4A4F',
  'action-active': '#4A4A4F',
  'primary-main': '#0055B8',
  'primary-dark': '#003F8A',
  'primary-light': '#D2E9FF',
  'error-main': '#B3001B',
  divider: '#6B6B70',
  'text-disabled': '#6B6B70'
}
export const HIGH_CONTRAST_DARK: Record<string, string> = {
  'background-default': '#000000',
  'background-paper': '#121212',
  'text-primary': '#FFFFFF',
  'text-secondary': '#D0D0D0',
  'primary-main': '#7CC0FF',
  'primary-contrastText': '#000000',
  'error-main': '#FF8A95',
  'error-contrastText': '#000000',
  divider: '#9A9A9F'
}
const asVariables = (palette: Record<string, string>): Record<string, string> =>
  Object.fromEntries(Object.entries(palette).map(([k, v]) => [V + k, v]))

const HIGH_CONTRAST_STYLES = {
  'html[data-contrast="more"]': asVariables(HIGH_CONTRAST_LIGHT),
  'html[data-contrast="more"][data-theme="dark"]':
    asVariables(HIGH_CONTRAST_DARK),
  // Edges of the fields, the search and the chips
  'html[data-contrast="more"] .MuiOutlinedInput-notchedOutline': {
    border: HC_EDGE
  },
  'html[data-contrast="more"] .MuiChip-root': { border: HC_EDGE },
  'html[data-contrast="more"] .MuiSwitch-track': {
    opacity: 1,
    backgroundColor: `var(${V}divider)`
  },
  'html[data-contrast="more"] .Mui-checked + .MuiSwitch-track': {
    backgroundColor: `var(${V}primary-main)`
  },
  'html[data-contrast="more"] [data-testid="message-bubble"]': {
    outline: HC_EDGE
  },
  'html[data-contrast="more"] [data-testid="header-actions"], html[data-contrast="more"] [data-testid="pinned-chip"]':
    { outline: HC_EDGE },
  // The current room, tab and section, the pressed chip
  'html[data-contrast="more"] [aria-current="page"], html[data-contrast="more"] [aria-pressed="true"], html[data-contrast="more"] .Mui-selected':
    { boxShadow: HC_CURRENT },
  'html[data-contrast="more"] :focus-visible': {
    outline: `3px solid var(${V}text-primary) !important`,
    outlineOffset: '2px'
  },
  // The long title wraps in place of the ellipsis, at 400 px and less
  '@media (max-width: 400px)': {
    'html[data-contrast="more"] h1.MuiTypography-noWrap, html[data-contrast="more"] h2.MuiTypography-noWrap, html[data-contrast="more"] [data-testid="pane-subtitle"], html[data-contrast="more"] [data-testid="pane-title-button"]':
      {
        whiteSpace: 'normal',
        overflowWrap: 'anywhere',
        textOverflow: 'clip',
        overflow: 'visible'
      }
  },
  // The system colours keep the states
  '@media (forced-colors: active)': {
    '[aria-current="page"], [aria-pressed="true"], .Mui-selected': {
      outline: '2px solid Highlight',
      outlineOffset: '-2px'
    },
    '.MuiBadge-badge': { border: '1px solid CanvasText' },
    // The shadow ring is dropped: the pills keep an edge (`html` to win over
    // the `outline: 0` of a MUI button)
    'html [data-testid="header-actions"], html [data-testid="pinned-chip"]': {
      outline: '1px solid CanvasText'
    }
  }
}

/**
 * The colours, corners and sizes are those of twake-mui, as the Library Twake
 * draws them (DECISION.md D245, reverses D23): no palette here.
 *
 * With « reduce motion », transitions and animations are cut to nothing
 * (RGAA 13.8).
 */
export const ACCESSIBLE_THEME: Partial<ThemeOptions> = {
  // A ring of 2 px in the primary colour on every control reached by the
  // keyboard (WCAG 2.4.7, 1.4.11): the default ripple or tint of MUI was
  // 1.1:1 to 1.6:1 against its surface, and some controls had none
  focusVisible: true,
  // With « reduce motion », the transitions of MUI take no time at all: the
  // CSS below stops the picture, this stops the wait too (focus, closing,
  // the backdrop that would take the next click) (D633)
  motion: { reducedMotion: 'system' },
  components: {
    // 16 px at least on a touch screen, under which iOS zooms the page into
    // a field and never zooms back (mobile-native §4, D635). `pxToRem(16)`
    // follows the text size of the settings (`TextScale`)
    MuiInputBase: {
      styleOverrides: {
        root: ({ theme }) => ({
          // Since MUI 9.6 `focusVisible` also rings a bare field, a square
          // inside the round search bar: its frame shows the focus
          '&.Mui-focused': { outlineStyle: 'none' },
          '@media (pointer: coarse)': {
            fontSize: `max(16px, ${theme.typography.pxToRem(16)})`
          }
        })
      }
    },
    MuiOutlinedInput: {
      styleOverrides: {
        // The choice of a select field shows the icon of its option beside
        // its label (D155), not above it
        input: {
          '&.MuiSelect-select': {
            display: 'flex',
            alignItems: 'center',
            '& .MuiListItemIcon-root': { height: 'auto', minHeight: 0 }
          }
        }
      }
    },
    MuiCssBaseline: {
      styleOverrides: {
        // Thin scroll bars without a track, grey enough for both schemes;
        // the standard properties for Chrome and Firefox, webkit for Safari
        '*': {
          scrollbarWidth: 'thin',
          scrollbarColor: 'rgba(128, 128, 128, 0.45) transparent'
        },
        // The panes scroll, never the page: a pane at its end does not hand
        // the wheel to the page, which would bounce (macOS)
        'html, body': { overscrollBehavior: 'none' },
        '::-webkit-scrollbar': { width: 8, height: 8 },
        '::-webkit-scrollbar-track': { background: 'transparent' },
        '::-webkit-scrollbar-thumb': {
          background: 'rgba(128, 128, 128, 0.45)',
          borderRadius: 4
        },
        // The whole app in shades of grey, chosen in the settings (D261);
        // on the root, filter makes no containing block for fixed elements
        'html[data-grayscale]': { filter: 'grayscale(1)' },
        ...HIGH_CONTRAST_STYLES,
        // Names start with a capital letter wherever a list or a message
        // shows them (class `capitalised-name`, never ids or files), whatever their owner typed (design review, D209)
        // An icon whose drawing touches its box (Copy) loses its edge at a
        // fractional position: never clip it
        '.twake-icon': { overflow: 'visible' },
        // A touch screen: no grey flash on a tap and no wait for a double
        // tap on the controls (mobile-native §3); a control that sets its
        // own `touch-action` (the call window, sliders) comes later and wins
        'button, a, [role="button"]': {
          WebkitTapHighlightColor: 'transparent',
          touchAction: 'manipulation'
        },
        '.capitalised-name::first-letter': {
          textTransform: 'uppercase'
        },
        '@media (prefers-reduced-motion: reduce)': {
          '*, *::before, *::after': {
            animationDuration: '0.01ms !important',
            animationIterationCount: '1 !important',
            transitionDuration: '0.01ms !important',
            scrollBehavior: 'auto !important'
          }
        }
      }
    },
    // twake-mui colours an icon button from `theme.palette`, the light scheme
    // whatever the one on screen: dark grey on the dark greys. The override
    // replaces its whole `root`, so the paddings of its sizes come along; to
    // fix in twake-mui, then remove
    MuiIconButton: {
      // twake-mui sizes them `large`: a hover of 56 px that touched the
      // edges of a bar. `medium` (48 px) leaves air (Clément, 2026-10-28)
      defaultProps: { size: 'medium' },
      styleOverrides: {
        root: {
          variants: [
            {
              props: { color: 'default' },
              style: { color: 'var(--twake-palette-text-secondary)' }
            },
            { props: { size: 'xsmall' }, style: { padding: '5px' } },
            { props: { size: 'small' }, style: { padding: '8px' } },
            { props: { size: 'medium' }, style: { padding: '12px' } },
            { props: { size: 'large' }, style: { padding: '16px' } }
          ]
        }
      }
    },
    // A button without a variant is a text button: twake-mui makes it a
    // filled pill, which turned every « Cancel » into a call to action. A
    // primary action says `variant="contained"`
    MuiButton: {
      defaultProps: { variant: 'text' }
    },
    // No fade: half-faded, a notice fails the contrast (AA), and it now
    // stays long enough to be measured
    MuiSnackbar: {
      defaultProps: { slotProps: { transition: { timeout: 0 } } }
    },
    // Tooltips smaller than the 16 px of twake-mui, always over what they
    // name, and 1 s before they show (Clément, 2026-10-07); once one shows,
    // its neighbours show at once (D633). Set on the popper: the `tooltip` slot
    // of twake-mui is a function, which deepmerge would replace whole
    MuiTooltip: {
      defaultProps: {
        // No fade: half-faded, a tip fails the contrast (AA)
        slotProps: { transition: { timeout: 0 } },
        placement: 'top',
        enterDelay: 1000,
        enterNextDelay: 0
      },
      styleOverrides: {
        popper: {
          '& .MuiTooltip-tooltip:not(.MuiTooltip-touch)': {
            fontSize: '0.8125rem',
            padding: '4px 8px'
          }
        }
      }
    }
  }
}

/**
 * A theme with more options on top, component by component: those of a
 * component that both set are taken from `more`.
 */
export function withThemeOptions(
  theme: Partial<ThemeOptions>,
  more: ThemeOptions
): Partial<ThemeOptions> {
  return { ...theme, components: { ...theme.components, ...more.components } }
}
