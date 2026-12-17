export function answer(
  status: number,
  body: unknown = {},
  headers: Record<string, string> = {}
): Response {
  return new Response(status === 204 ? null : JSON.stringify(body), {
    status,
    headers
  })
}
