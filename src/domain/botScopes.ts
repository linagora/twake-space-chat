export type BotScopes = Readonly<
  Partial<Record<string, { readonly rooms: readonly string[] }>>
>

export function readBotScopes(content: unknown): BotScopes {
  if (typeof content !== 'object' || content === null) return {}
  return Object.fromEntries(
    Object.entries(content).flatMap(([bot, entry]) => {
      const rooms: unknown = (entry as { rooms?: unknown } | null)?.rooms
      return Array.isArray(rooms) &&
        rooms.every(room => typeof room === 'string')
        ? [[bot, { rooms: rooms as string[] }]]
        : []
    })
  )
}
