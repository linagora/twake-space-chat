/** The messages whose file Chat saved to Twake Drive (D904), per room. */
export interface DriveSaves {
  /** The event ids marked in the room, the newest last; none when unknown. */
  fetchDriveSaves: (roomId: string) => Promise<string[]>
  /** Marks a message (500 newest kept); rejects when the homeserver refuses. */
  markSavedToDrive: (roomId: string, eventId: string) => Promise<void>
}
