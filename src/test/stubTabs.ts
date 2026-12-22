import { screen } from '@testing-library/react'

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
    opened: () => [
      ...open.mock.calls.flatMap(([url]) =>
        url === undefined || String(url) === '' ? [] : [String(url)]
      ),
      ...tabs.flatMap(tab => (tab.location.href ? [tab.location.href] : []))
    ]
  }
}

export const linkTo = (href: string): boolean =>
  screen.queryAllByRole('link').some(link => link.getAttribute('href') === href)
