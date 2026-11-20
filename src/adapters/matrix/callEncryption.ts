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
