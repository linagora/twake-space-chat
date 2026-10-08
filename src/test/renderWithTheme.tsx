import { render, type RenderResult } from '@testing-library/react'
import { type ReactElement } from 'react'

import { TwakeMuiThemeProvider } from '@linagora/twake-mui'

import { ACCESSIBLE_THEME } from '@/app/theme'

/** Renders in the theme of the app, with its AA corrections. */
export function renderWithTheme(ui: ReactElement): RenderResult {
  return render(
    <TwakeMuiThemeProvider themeOptions={ACCESSIBLE_THEME}>
      {ui}
    </TwakeMuiThemeProvider>
  )
}
