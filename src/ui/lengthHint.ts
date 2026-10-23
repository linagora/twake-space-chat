/**
 * « 92/100 » under a field close to its cap (D344), nothing before: the
 * counter of every field with a `maxLength`.
 */
export function lengthHint(text: string, max: number): string | undefined {
  return text.length >= max - 20
    ? `${String(text.length)}/${String(max)}`
    : undefined
}
