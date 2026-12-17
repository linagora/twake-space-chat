import { type DriveSaves } from '@/application/ports/DriveSaves'

export type FetchDriveSaves = (roomId: string) => Promise<string[]>
export type MarkSavedToDrive = (
  roomId: string,
  eventId: string
) => Promise<void>

export function makeDriveSaves(deps: { driveSaves?: DriveSaves }): {
  fetchDriveSaves: FetchDriveSaves
  markSavedToDrive: MarkSavedToDrive
} {
  const { driveSaves } = deps

  return {
    fetchDriveSaves: roomId =>
      driveSaves ? driveSaves.fetchDriveSaves(roomId) : Promise.resolve([]),
    markSavedToDrive: (roomId, eventId) =>
      driveSaves
        ? driveSaves.markSavedToDrive(roomId, eventId)
        : Promise.resolve()
  }
}
