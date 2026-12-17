export interface DriveSaves {
  fetchDriveSaves: (roomId: string) => Promise<string[]>
  markSavedToDrive: (roomId: string, eventId: string) => Promise<void>
}
