import { render, type RenderResult } from '@testing-library/react'
import { type ReactElement } from 'react'

import { TwakeMuiThemeProvider } from '@linagora/twake-mui'

import { ACCESSIBLE_THEME } from '@/app/theme'

/** In the theme of the app: what `rerender` takes to keep the tree. */
export const themed = (ui: ReactElement): ReactElement => (
  <TwakeMuiThemeProvider themeOptions={ACCESSIBLE_THEME}>
    {ui}
  </TwakeMuiThemeProvider>
)

/** Renders in the theme of the app, with its AA corrections. */
export function renderWithTheme(ui: ReactElement): RenderResult {
  return render(themed(ui))
}
