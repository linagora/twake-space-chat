/**
 * The room a route names: a link by address (#general:server) names the room
 * of the list with that address, any other its id.
 */
export function roomIdOfRoute(
  routeId: string,
  rooms: readonly { id: string; alias?: string | null }[]
): string {
  if (!routeId.startsWith('#')) return routeId
  return rooms.find(room => room.alias === routeId)?.id ?? routeId
}
