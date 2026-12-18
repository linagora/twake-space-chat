export const sameJson = (a: unknown, b: unknown): boolean =>
  JSON.stringify(a) === JSON.stringify(b)

export function localEcho<T>(
  here: T | undefined,
  synced: T,
  same: (a: T, b: T) => boolean = (a, b) => a === b
): { value: T; isEchoed: boolean } {
  if (here === undefined) return { value: synced, isEchoed: false }
  const isEchoed = same(here, synced)
  return { value: isEchoed ? synced : here, isEchoed }
}
