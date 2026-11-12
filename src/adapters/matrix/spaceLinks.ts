import { EventType, MatrixError, type MatrixClient } from 'matrix-js-sdk'

import { liveState } from './liveState'

interface SpaceLink {
  space: string
  lists: boolean
  declares: boolean
}

/** Known means joined: a left room stays in the client with a frozen state. */
const joined = (client: MatrixClient, id: string): boolean =>
  client.getRoom(id)?.getMyMembership() === 'join'

const filled = (e: { getContent(): object } | null | undefined): boolean =>
  !!e && Object.keys(e.getContent()).length > 0

/**
 * Every space linked to the room, read from both ends: the non-empty
 * `m.space.parent` of the room and the non-empty `m.space.child` of the
 * spaces the client knows (another client may write only one of the two).
 */
function spaceLinksOf(client: MatrixClient, roomId: string): SpaceLink[] {
  const declared = (
    liveState(client.getRoom(roomId))?.getStateEvents(EventType.SpaceParent) ??
    []
  )
    .filter(filled)
    .map(e => String(e.getStateKey()))
  const listing = client
    .getRooms()
    .filter(
      space =>
        space.getMyMembership() === 'join' &&
        filled(liveState(space)?.getStateEvents(EventType.SpaceChild, roomId))
    )
    .map(space => space.roomId)
  return [...new Set([...declared, ...listing])].map(space => ({
    space,
    lists: listing.includes(space),
    declares: declared.includes(space)
  }))
}

/** False when the client knows the space and the user may not add to it; an unknown space is left to the server. */
function mayAddChildren(client: MatrixClient, spaceId: string): boolean {
  const space = client.getRoom(spaceId)
  return (
    !space ||
    !joined(client, spaceId) ||
    !!liveState(space)?.maySendStateEvent(EventType.SpaceChild, space.myUserId)
  )
}

type Write = Parameters<MatrixClient['sendStateEvent']>

/** What is missing in the target. */
function missingWrites(
  roomId: string,
  spaceId: string | null,
  here: SpaceLink | undefined,
  via: { child: string[]; parent: string[] }
): Write[] {
  if (spaceId === null) return []
  const child: Write = [
    spaceId,
    EventType.SpaceChild,
    { via: via.child },
    roomId
  ]
  const parent: Write = [
    roomId,
    EventType.SpaceParent,
    { via: via.parent, canonical: true },
    spaceId
  ]
  return [...(here?.lists ? [] : [child]), ...(here?.declares ? [] : [parent])]
}

interface Step {
  write: Write
  /** Best effort: a refusal or a missing room is ignored (a space the client has not joined). */
  soft: boolean
}

const hard = (write: Write): Step => ({ write, soft: false })

/** The removal of a link of another space. */
function removals(
  client: MatrixClient,
  roomId: string,
  { space, lists, declares }: SpaceLink
): Step[] {
  // A space the client does not know may list the room: clear it, best effort
  const blind = declares && !lists && !joined(client, space)
  const child: Step = {
    write: [space, EventType.SpaceChild, {}, roomId],
    soft: blind
  }
  const parent = hard([roomId, EventType.SpaceParent, {}, space])
  const clears = lists || blind ? [child] : []
  const own = declares ? [parent] : []
  // Blind: the room's own link goes first, so a retry never depends on the child clear
  return blind ? [...own, ...clears] : [...clears, ...own]
}

async function send(
  client: MatrixClient,
  { write, soft }: Step
): Promise<void> {
  try {
    await client.sendStateEvent(...write)
  } catch (e) {
    const gone =
      e instanceof MatrixError &&
      (e.errcode === 'M_FORBIDDEN' || e.errcode === 'M_NOT_FOUND')
    if (!(soft && gone)) throw e
  }
}

/**
 * Puts the room in the space (or in none) and converges: writes what is
 * missing there, then removes every other link, read from both ends. Refuses
 * before any write what the client knows the user may not do.
 */
export async function moveRoomToSpace(
  client: MatrixClient,
  roomId: string,
  spaceId: string | null,
  via: { child: string[]; parent: string[] }
): Promise<void> {
  const links = spaceLinksOf(client, roomId)
  const here = links.find(l => l.space === spaceId)
  const old = links.filter(l => l.space !== spaceId)
  const touched = [
    ...old.filter(l => l.lists).map(l => l.space),
    ...(spaceId !== null && !(here?.lists && here.declares) ? [spaceId] : [])
  ]
  if (!touched.every(id => mayAddChildren(client, id))) {
    throw new MatrixError({ errcode: 'M_FORBIDDEN' }, 403)
  }
  const steps = [
    ...missingWrites(roomId, spaceId, here, via).map(hard),
    ...old.flatMap(link => removals(client, roomId, link))
  ]
  for (const step of steps) await send(client, step)
}
