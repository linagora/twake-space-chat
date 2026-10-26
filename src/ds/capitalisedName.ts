/**
 * The class that gives a name its capital (the rule is in `app/theme.ts`,
 * D209). A Matrix id, a file name or an e-mail is no name: left as it is.
 */
export function capitalisedName(name: string): string | undefined {
  return name.startsWith('@') ? undefined : 'capitalised-name'
}
