// What waits for an undo needs the page and the session it started in:
// whatever ends one of them sends it first
export const held = new Set<(isPageClosing: boolean) => Promise<void>>()

export async function sendHeld(isPageClosing = false): Promise<void> {
  await Promise.allSettled([...held].map(send => send(isPageClosing)))
}
