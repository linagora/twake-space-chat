import { type ThemeOptions } from '@mui/material/styles'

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
  components: {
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
        // Names start with a capital letter wherever a list or a message
        // shows them (class `capitalised-name`, never ids or files), whatever their owner typed (design review, D209)
        // An icon whose drawing touches its box (Copy) loses its edge at a
        // fractional position: never clip it
        '.twake-icon': { overflow: 'visible' },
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
    // name, and 1 s before they show (Clément, 2026-10-07). Set on the popper: the `tooltip` slot
    // of twake-mui is a function, which deepmerge would replace whole
    MuiTooltip: {
      defaultProps: {
        // No fade: half-faded, a tip fails the contrast (AA)
        slotProps: { transition: { timeout: 0 } },
        placement: 'top',
        enterDelay: 1000,
        enterNextDelay: 1000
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
