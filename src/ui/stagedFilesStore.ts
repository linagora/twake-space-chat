import { type StagedFile } from './outgoingFiles'

/**
 * The files picked and not sent yet, per conversation (same key as the text
 * draft: `draftKey(roomId, threadId)`, here with the account in front). Kept
 * in memory for the life of the page only: a `File` cannot go to the storage
 * the text draft uses, so a reload drops them. Outside React so that the
 * files outlive the pane, which is unmounted when the user switches room.
 */
const kept = new Map<string, readonly StagedFile[]>()

/** The files waiting in a conversation, none by default. */
export function readStaged(key: string): readonly StagedFile[] {
  return kept.get(key) ?? []
}

/** Replaces what waits in a conversation; an empty list forgets the entry. */
export function writeStaged(key: string, files: readonly StagedFile[]): void {
  if (files.length === 0) kept.delete(key)
  else kept.set(key, files)
}

/** Forgets every waiting file (the tests: each starts from an empty page). */
export function clearStagedFiles(): void {
  kept.clear()
}
