export function roomIdOfRoute(
  routeId: string,
  rooms: readonly { id: string; alias?: string | null }[]
): string {
  if (!routeId.startsWith('#')) return routeId
  return rooms.find(room => room.alias === routeId)?.id ?? routeId
}
