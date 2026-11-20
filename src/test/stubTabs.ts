import { screen } from '@testing-library/react'

/**
 * The tabs the page opens: where each one went. Refused, `window.open`
 * answers null, as a browser that blocks a tab opened without a click.
 */
export function stubTabs(isRefused = false): { opened: () => string[] } {
  const tabs: { location: { href: string } }[] = []
  const open = jest.spyOn(window, 'open').mockImplementation(() => {
    if (isRefused) return null
    const location = { href: '' }
    const tab = Object.create(window) as Window
    Object.defineProperties(tab, {
      opener: { value: window, writable: true },
      location: { value: location }
    })
    tabs.push({ location })
    return tab
  })
  return {
    // Opened at its address, or blank and then sent there
    opened: () => [
      ...open.mock.calls.flatMap(([url]) =>
        url === undefined || String(url) === '' ? [] : [String(url)]
      ),
      ...tabs.flatMap(tab => (tab.location.href ? [tab.location.href] : []))
    ]
  }
}

/** A link one click away, to `href`. */
export const linkTo = (href: string): boolean =>
  screen.queryAllByRole('link').some(link => link.getAttribute('href') === href)
