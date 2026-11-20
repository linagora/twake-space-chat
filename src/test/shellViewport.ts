/**
 * The width the frame of the chat (`ChatShell`) is asked to lay out for, in
 * jsdom, which lays nothing out:
 * - `phone`: under 769 px, one pane at a time;
 * - `floating`: too narrow for the list, the conversation and the side pane,
 *   which then floats over the conversation (D220);
 * - `docked`: wide enough, the side pane is a column of its own.
 *
 * A phone matches the `max-width` queries alone, the floating width those
 * that give both ends of a range.
 */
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
