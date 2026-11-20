/** What the picker of Twake Drive shows (D36). */
export interface DrivePickOptions {
  /** The label of Drive's button that attaches: « Attach ». */
  attachLabel: string
  /** The label of Drive's button that shares a link: « Send a link ». */
  linkLabel: string
  theme: 'light' | 'dark'
  /** Files over it cannot be picked (the upload limit of the homeserver). */
  maxFileSize: number
  /** The picker is ready to use: it shows its own close button. */
  onReady: () => void
  /** The picker asks for the close button of the dialog, or gives it up. */
  onCloseButton: (isShown: boolean) => void
}

/** A public sharing link of Drive, for a file or a folder (D200). */
export interface DriveLink {
  name: string
  url: string
}

/**
 * What the user picked: the files, downloaded, or their links. The
 * shortcuts picked (a `.url` file) are left out of the files and counted.
 */
export type DrivePick =
  | { kind: 'files'; files: readonly File[]; shortcuts: number }
  | { kind: 'links'; links: readonly DriveLink[] }

/**
 * Where a picker that fails stopped (#1257): `sdk` (no client of the stack
 * can be built), `token` (the exchange of the ID token failed), `intent-create`
 * (the stack gives no picker), `intent-timeout` (the picker never showed).
 * The one list of the stages: the type and its guard are derived from it.
 */
export const DRIVE_PICK_STAGES = [
  'sdk',
  'token',
  'intent-create',
  'intent-timeout'
] as const

export type DrivePickStage = (typeof DRIVE_PICK_STAGES)[number]

/**
 * Says whether a value read on an error is a stage of the picker. An error
 * comes from outside the types (anything may be thrown, with any `stage`):
 * the diagnostics take a known stage for name, never such a value as is.
 * Used by: `useDrivePicker` (`reportStage`).
 */
export function isDrivePickStage(value: unknown): value is DrivePickStage {
  return (DRIVE_PICK_STAGES as readonly unknown[]).includes(value)
}

/** What `pick` rejects with at one of the stages: never carries a token. */
export class DrivePickError extends Error {
  readonly stage: DrivePickStage

  constructor(stage: DrivePickStage, message = `drive_${stage}`) {
    super(message)
    this.name = 'DrivePickError'
    this.stage = stage
  }
}

/**
 * The file picker of Twake Drive: the user browses their Drive and picks
 * files, which come back downloaded, to be sent as attachments, or as
 * public sharing links (D200).
 */
export interface DrivePicker {
  /** Signed in to the Twake SSO in this page: Drive takes its token. */
  isSignedIn: () => boolean
  /** Sends the user to the Twake SSO; they come back to this page. */
  signIn: () => Promise<void>
  /**
   * Shows the picker in `container`. What the user picked, null when they
   * cancel. Rejects when Drive cannot be reached or gives no file, with a
   * `DrivePickError` at the stages it names.
   */
  pick: (
    container: HTMLElement,
    options: DrivePickOptions
  ) => Promise<DrivePick | null>
  /** Closes the picker shown, if any (its promise never settles then). */
  stop: () => void
}
