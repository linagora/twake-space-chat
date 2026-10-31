/**
 * The names the user gave their contacts, kept across reloads: ToM answers
 * in a second or more, and without them every reload would show Matrix names
 * for a moment (D302).
 */
export interface ContactNamesCache {
  /** Null when nothing was kept for this account. */
  read(): ReadonlyMap<string, string> | null
  write(names: ReadonlyMap<string, string>): void
}
