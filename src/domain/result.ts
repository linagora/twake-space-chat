export type Result<E extends string> = { ok: true } | { ok: false; error: E }
