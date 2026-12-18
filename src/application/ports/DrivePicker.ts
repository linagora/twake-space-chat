export interface DrivePickOptions {
  attachLabel: string
  linkLabel: string
  theme: 'light' | 'dark'
  maxFileSize: number
  onReady: () => void
  onCloseButton: (isShown: boolean) => void
}

export interface DriveLink {
  name: string
  url: string
}

export type DrivePick =
  | { kind: 'files'; files: readonly File[]; shortcuts: number }
  | { kind: 'links'; links: readonly DriveLink[] }

export const DRIVE_PICK_STAGES = [
  'sdk',
  'token',
  'intent-create',
  'intent-timeout'
] as const

export type DrivePickStage = (typeof DRIVE_PICK_STAGES)[number]

export function isDrivePickStage(value: unknown): value is DrivePickStage {
  return (DRIVE_PICK_STAGES as readonly unknown[]).includes(value)
}

export class DrivePickError extends Error {
  readonly stage: DrivePickStage

  constructor(stage: DrivePickStage, message = `drive_${stage}`) {
    super(message)
    this.name = 'DrivePickError'
    this.stage = stage
  }
}

export interface DrivePicker {
  isSignedIn: () => boolean
  signIn: () => Promise<void>
  pick: (
    container: HTMLElement,
    options: DrivePickOptions
  ) => Promise<DrivePick | null>
  stop: () => void
}
