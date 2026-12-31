import { type ThemeOptions } from '@mui/material/styles'

const V = '--twake-palette-'
const HC_EDGE = `1px solid var(${V}divider)`
const HC_CURRENT = `inset 0 0 0 2px var(${V}primary-main)`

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
  'html[data-contrast="more"] [aria-current="page"], html[data-contrast="more"] [aria-pressed="true"], html[data-contrast="more"] .Mui-selected':
    { boxShadow: HC_CURRENT },
  'html[data-contrast="more"] :focus-visible': {
    outline: `3px solid var(${V}text-primary) !important`,
    outlineOffset: '2px'
  },
  '@media (max-width: 400px)': {
    'html[data-contrast="more"] h1.MuiTypography-noWrap, html[data-contrast="more"] h2.MuiTypography-noWrap, html[data-contrast="more"] [data-testid="pane-subtitle"], html[data-contrast="more"] [data-testid="pane-title-button"]':
      {
        whiteSpace: 'normal',
        overflowWrap: 'anywhere',
        textOverflow: 'clip',
        overflow: 'visible'
      }
  },
  '@media (forced-colors: active)': {
    '[aria-current="page"], [aria-pressed="true"], .Mui-selected': {
      outline: '2px solid Highlight',
      outlineOffset: '-2px'
    },
    '.MuiBadge-badge': { border: '1px solid CanvasText' },
    'html [data-testid="header-actions"], html [data-testid="pinned-chip"]': {
      outline: '1px solid CanvasText'
    }
  }
}

const LINK_OUT = `url("data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><path d="M14.222 14.222H1.778V1.778H8V0H1.778C.79 0 0 .8 0 1.778v12.444C0 15.2.791 16 1.778 16h12.444C15.2 16 16 15.2 16 14.222V8h-1.778zM9.778 0v1.778h3.19l-8.737 8.738 1.253 1.253 8.738-8.738v3.191H16V0z"/></svg>'
)}")`
const OUT = 'html[data-teams-tab] a[target="_blank"]'
const CUT_OUT = [
  `${OUT}[data-bare-link]`,
  `${OUT}[data-testid="link-row-open"]`
]

// The Teams Store asks for this sign on a link that leaves Teams. A card says
// with data-link-out which of its words names the place it opens.
const LINKS_OUT_OF_TEAMS = {
  [`${OUT}:not(:has([data-link-out]))::after, ${OUT} [data-link-out]::after`]: {
    content: '""',
    display: 'inline-block',
    flex: 'none',
    width: '0.75em',
    height: '0.75em',
    marginInlineStart: '0.4em',
    backgroundColor: 'currentColor',
    mask: `${LINK_OUT} no-repeat center / contain`,
    forcedColorAdjust: 'none'
  },
  [CUT_OUT.join()]: {
    display: 'inline-block',
    maxWidth: '100%',
    position: 'relative',
    paddingInlineEnd: '1.4em'
  },
  [CUT_OUT.map(link => `${link}::after`).join()]: {
    position: 'absolute',
    insetBlockStart: 'calc(50% - 0.375em)',
    insetInlineEnd: '0.3em',
    marginInlineStart: 0
  },
  [`${OUT}.MuiIconButton-root::after`]: {
    position: 'absolute',
    insetBlockStart: 2,
    insetInlineEnd: 2,
    marginInlineStart: 0,
    fontSize: '0.75rem'
  }
}

export const ACCESSIBLE_THEME: Partial<ThemeOptions> = {
  focusVisible: true,
  motion: { reducedMotion: 'system' },
  components: {
    MuiInputBase: {
      styleOverrides: {
        root: ({ theme }) => ({
          '&.Mui-focused': { outlineStyle: 'none' },
          '@media (pointer: coarse)': {
            fontSize: `max(16px, ${theme.typography.pxToRem(16)})`
          }
        })
      }
    },
    MuiOutlinedInput: {
      styleOverrides: {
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
        '*': {
          scrollbarWidth: 'thin',
          scrollbarColor: 'rgba(128, 128, 128, 0.45) transparent'
        },
        'html, body': { overscrollBehavior: 'none' },
        '::-webkit-scrollbar': { width: 8, height: 8 },
        '::-webkit-scrollbar-track': { background: 'transparent' },
        '::-webkit-scrollbar-thumb': {
          background: 'rgba(128, 128, 128, 0.45)',
          borderRadius: 4
        },
        'html[data-grayscale]': { filter: 'grayscale(1)' },
        ...HIGH_CONTRAST_STYLES,
        ...LINKS_OUT_OF_TEAMS,
        '.twake-icon': { overflow: 'visible' },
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
    MuiIconButton: {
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
    MuiButton: {
      defaultProps: { variant: 'text' }
    },
    MuiSnackbar: {
      defaultProps: { slotProps: { transition: { timeout: 0 } } }
    },
    MuiTooltip: {
      defaultProps: {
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

export function withThemeOptions(
  theme: Partial<ThemeOptions>,
  more: ThemeOptions
): Partial<ThemeOptions> {
  return { ...theme, components: { ...theme.components, ...more.components } }
}
