export function lengthHint(text: string, max: number): string | undefined {
  return text.length >= max - 20
    ? `${String(text.length)}/${String(max)}`
    : undefined
}
