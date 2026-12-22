export function setShellViewport(kind: 'phone' | 'floating' | 'docked'): void {
  window.matchMedia = jest.fn().mockImplementation((query: string) => {
    const hasMax = query.includes('max-width')
    const hasMin = query.includes('min-width')
    return {
      matches:
        (kind === 'phone' && hasMax && !hasMin) ||
        (kind === 'floating' && hasMax && hasMin),
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      addListener: () => undefined,
      removeListener: () => undefined
    }
  })
}
