export function isRoomCallMembership(content: {
  application?: unknown
  call_id?: unknown
}): boolean {
  return (
    (content.application ?? 'm.call') === 'm.call' &&
    (content.call_id ?? '') === ''
  )
}
