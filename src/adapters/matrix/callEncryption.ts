/**
 * Whether the call is encrypted, in the membership of a Twake client. Read
 * only, for a call started under the old rule (D30 D-c): no longer written.
 */
export const ENCRYPTED_KEY = 'app.twake.encrypted'

/**
 * What the call decided: the flag of the oldest membership that carries one,
 * which is the one who started it, so that a later member cannot turn the
 * call to clear for those who join after. Null when no membership has it.
 * ponytail: `createdAt` is the member's own `created_ts`, a lie there beats it.
 */
export function chooseCallEncryption(
  members: readonly { createdAt: number; content: Record<string, unknown> }[]
): boolean | null {
  const flagged = members
    .filter(member => typeof member.content[ENCRYPTED_KEY] === 'boolean')
    .sort((a, b) => a.createdAt - b.createdAt)
  return (flagged[0]?.content[ENCRYPTED_KEY] as boolean | undefined) ?? null
}

/**
 * Whether a membership is one of the call of the room (MSC4143): the `m.call`
 * application and no other call id. Another application of the room is not
 * counted in the call. A membership without them is the older form.
 */
export function isRoomCallMembership(content: {
  application?: unknown
  call_id?: unknown
}): boolean {
  return (
    (content.application ?? 'm.call') === 'm.call' &&
    (content.call_id ?? '') === ''
  )
}
