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
  // A ring of 2 px in the primary colour on every control reached by the
  // keyboard (WCAG 2.4.7, 1.4.11): the default ripple or tint of MUI was
  // 1.1:1 to 1.6:1 against its surface, and some controls had none
  focusVisible: true,
  components: {
    // The edge of a text field at 3:1 at least against its surface (WCAG
    // 1.4.11): the border of twake-mui was 1.3:1 on white
    MuiOutlinedInput: {
      styleOverrides: {
        notchedOutline: {
          borderColor:
            'color-mix(in srgb, var(--twake-palette-text-secondary) 75%, transparent)'
        },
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
        // Buttons have 12 px corners, not pills nor circles (Twake Chat
        // mockups): two classes beat the one of each component style
        '.MuiButtonBase-root.MuiButton-root, .MuiButtonBase-root.MuiIconButton-root, .MuiButtonBase-root.MuiFab-root, .MuiButtonBase-root.MuiToggleButton-root, .MuiChip-root.MuiChip-root':
          { borderRadius: 12 },
        // Names start with a capital letter wherever a list or a message
        // shows them, whatever their owner typed (design review, D209)
        '.MuiListItemText-primary::first-letter': {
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
    // The switch of twake-mui (cozy-ui) is a thick pill, 44 × 28, that starts
    // left of the radios it sits under: here a slim one, 36 × 20 with a 16 px
    // thumb, in line with them (the margins make up for the -11 px of a
    // `FormControlLabel`). Only sizes: the colours stay those of twake-mui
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
    // White on the #909294 of twake-mui was 3.1:1; on this grey, 10:1
    MuiSnackbarContent: {
      styleOverrides: { root: { backgroundColor: '#424242' } }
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
    },
    MuiSwitch: {
      styleOverrides: {
        root: {
          width: 36,
          height: 20,
          padding: 0,
          margin: '10px 12px 10px 11px',
          flexShrink: 0,
          '& .MuiSwitch-switchBase': { padding: 2, top: 0, left: 0 },
          '& .MuiSwitch-switchBase.Mui-checked': {
            transform: 'translateX(16px)'
          },
          '& .MuiSwitch-switchBase .switchThumb': { width: 16, height: 16 },
          '& .MuiSwitch-track': { width: '100%', borderRadius: 10 }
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
