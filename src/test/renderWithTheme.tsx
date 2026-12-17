import { render, type RenderResult } from '@testing-library/react'
import { type ReactElement } from 'react'

import { TwakeMuiThemeProvider } from '@linagora/twake-mui'

import { ACCESSIBLE_THEME } from '@/app/theme'

export const themed = (ui: ReactElement): ReactElement => (
  <TwakeMuiThemeProvider themeOptions={ACCESSIBLE_THEME}>
    {ui}
  </TwakeMuiThemeProvider>
)

export function renderWithTheme(ui: ReactElement): RenderResult {
  return render(themed(ui))
}
