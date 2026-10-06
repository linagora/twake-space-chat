/** Outcome of an operation that returns nothing but can fail. */
export type Result<E extends string> = { ok: true } | { ok: false; error: E }
