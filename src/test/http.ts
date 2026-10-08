/** A JSON answer of `fetch`, for the specs of the HTTP adapters. */
export function answer(
  status: number,
  body: unknown = {},
  headers: Record<string, string> = {}
): Response {
  // A 204 has no body
  return new Response(status === 204 ? null : JSON.stringify(body), {
    status,
    headers
  })
}
