/** A computed length as pixels: « 1rem » is 16 px, « 12px » is 12 px. */
export const px = (length: string): number =>
  length.endsWith('rem') ? parseFloat(length) * 16 : parseFloat(length)
