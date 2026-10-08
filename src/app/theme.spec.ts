import { ACCESSIBLE_THEME, withThemeOptions } from './theme'

describe('withThemeOptions', () => {
  it('adds the components of the options and keeps those of the theme', () => {
    const container = (): HTMLElement | null => null
    const theme = withThemeOptions(ACCESSIBLE_THEME, {
      components: { MuiDialog: { defaultProps: { container } } }
    })
    expect(theme.components?.MuiDialog?.defaultProps?.container).toBe(container)
    expect(theme.components?.MuiOutlinedInput).toBe(
      ACCESSIBLE_THEME.components?.MuiOutlinedInput
    )
    expect(theme.focusVisible).toBe(true)
  })
})
