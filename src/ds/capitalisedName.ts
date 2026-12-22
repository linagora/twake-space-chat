export function capitalisedName(name: string): string | undefined {
  return /^[@!#]/.test(name) ? undefined : 'capitalised-name'
}

export function capitalisedText(name: string): string {
  if (!capitalisedName(name)) return name
  return name.replace(/^\p{P}*\p{L}/u, start => start.toUpperCase())
}
