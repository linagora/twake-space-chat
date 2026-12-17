import { type StagedFile } from './outgoingFiles'

const kept = new Map<string, readonly StagedFile[]>()

export function readStaged(key: string): readonly StagedFile[] {
  return kept.get(key) ?? []
}

export function writeStaged(key: string, files: readonly StagedFile[]): void {
  if (files.length === 0) kept.delete(key)
  else kept.set(key, files)
}

export function clearStagedFiles(): void {
  kept.clear()
}
