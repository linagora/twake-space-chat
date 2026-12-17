export interface ContactNamesCache {
  read(): ReadonlyMap<string, string> | null
  write(names: ReadonlyMap<string, string>): void
}
