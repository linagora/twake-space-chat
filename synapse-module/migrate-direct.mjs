#!/usr/bin/env node
/* eslint-disable no-console -- a command line tool: its output is the report */
// Migrates the old rooms of two people to real direct messages: the room goes
// into the `m.direct` account data of each LOCAL member (Matrix client-server
// spec, "Direct Messaging"; DECISION.md D418). History is never touched. Dry
// run by default.
//
//   SYNAPSE_URL=https://matrix.example.com ADMIN_TOKEN=… SERVER_NAME=example.com \
//   LISTENER=@twake-assistant:example.com \
//   node migrate-direct.mjs [--apply --backup-dir DIR] [--only-a] [--users REGEX] [--csv] [--forget-empty]
//
// Class A: the invitation that made the room carried `is_direct: true` (read
// in the history: the join replaced it in the state). Class B: a heuristic,
// a room of exactly two people with no name, topic, avatar, space link,
// app.twake.chat.* marker, bot or listener, and an invite-only join rule.
// `--only-a` keeps class A alone. Everything else is skipped with a reason.
//
// A pair with several candidate rooms (or one already in m.direct) keeps the
// room with the MOST messages as its direct message (tie: the most recent).
// The others stay as an archive: out of m.direct, never deleted. An empty one
// is left and forgotten only with `--forget-empty`.
//
// m.direct is merged (union), saved to `--backup-dir` before the write and
// read again to verify. A user of another server is reported, not touched.
// Tokens are short, from the admin API, and logged out at the end.

import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const BOT = /^@(bot|hermes)_/
// What counts as a message: a room with only a sticker, a poll or a call event
// is not empty
const MESSAGE_TYPES = [
  'm.room.message',
  'm.room.encrypted',
  'm.sticker',
  'm.poll.start',
  'org.matrix.msc3381.poll.start',
  'm.call.invite',
  'm.rtc.notification',
  'org.matrix.msc4075.rtc.notification'
]
// A room whose state holds anything else is never left, even with no message
const PLAIN_STATE = new Set([
  'm.room.create',
  'm.room.member',
  'm.room.power_levels',
  'm.room.join_rules',
  'm.room.history_visibility',
  'm.room.guest_access',
  'm.room.encryption'
])

/**
 * Class of a room from its current `state` (events) and a `history` summary:
 * { everHadThirdMember, originalInviteIsDirect, alreadyDirect, messageCount }.
 * Returns { kind: 'A' | 'B', users: [two ids], reason } or { kind: 'skip', reason }.
 */
export function classify(
  state,
  history = {},
  { onlyA = false, listener } = {}
) {
  const skip = reason => ({ kind: 'skip', reason })
  const of = type => state.filter(event => event.type === type)
  const filled = type => of(type).some(e => Object.keys(e.content ?? {}).length)
  const create = of('m.room.create')[0]
  if (create?.content?.type === 'm.space') return skip('space')
  if (
    Object.keys(create?.content ?? {}).some(k =>
      k.startsWith('app.twake.chat.')
    )
  ) {
    return skip('twake_room')
  }
  if (filled('m.space.parent')) return skip('space_child')
  const members = of('m.room.member').filter(event =>
    ['join', 'invite'].includes(event.content?.membership)
  )
  const users = members.map(event => event.state_key)
  if (
    users.length !== 2 ||
    !members.some(e => e.content.membership === 'join')
  ) {
    return skip('not_two')
  }
  if (users.some(user => BOT.test(user) || user === listener))
    return skip('bot')
  if (history.everHadThirdMember) return skip('third_member')
  if (history.alreadyDirect) return skip('already_direct')
  if (history.originalInviteIsDirect) {
    return { kind: 'A', users, reason: 'original invite is_direct' }
  }
  if (onlyA) return skip('not_a')
  if (['m.room.name', 'm.room.topic', 'm.room.avatar'].some(filled)) {
    return skip('named')
  }
  if (of('m.room.join_rules')[0]?.content?.join_rule !== 'invite') {
    return skip('not_invite_only')
  }
  return { kind: 'B', users, reason: 'two people, no group marks' }
}

/**
 * The room that stays the direct message of a pair: the most messages, then
 * the most recent (`lastTs`), then the id (stable). Rooms are
 * { roomId, messageCount, lastTs }. Returns { canonical, others }.
 */
export function pickCanonical(rooms) {
  const sorted = [...rooms].sort(
    (a, b) =>
      (b.messageCount ?? 0) - (a.messageCount ?? 0) ||
      (b.lastTs ?? 0) - (a.lastTs ?? 0) ||
      (a.roomId < b.roomId ? -1 : 1)
  )
  return { canonical: sorted[0] ?? null, others: sorted.slice(1) }
}

/**
 * m.direct content after adding the rooms `add` and removing the rooms
 * `remove` under `otherUserId`. Union only: every other key and room stays.
 * Does not change `current`.
 */
export function mergeDirect(current, otherUserId, add = [], remove = []) {
  const rooms = (current?.[otherUserId] ?? []).filter(
    id => !remove.includes(id)
  )
  for (const id of [add].flat()) if (!rooms.includes(id)) rooms.push(id)
  const { [otherUserId]: _old, ...rest } = current ?? {}
  return rooms.length ? { ...rest, [otherUserId]: rooms } : rest
}

// --- Synapse ---------------------------------------------------------------

function makeApi(base, adminToken) {
  async function call(path, { token = adminToken, method = 'GET', body } = {}) {
    const response = await fetch(new URL(path, base), {
      method,
      headers: {
        authorization: `Bearer ${token}`,
        ...(body ? { 'content-type': 'application/json' } : {})
      },
      body: body && JSON.stringify(body)
    })
    if (!response.ok) {
      throw new Error(`${method} ${path.split('?')[0]}: ${response.status}`)
    }
    return response.json()
  }
  const tokens = new Map()
  const tokenOf = async user => {
    if (!tokens.has(user)) {
      const { access_token } = await call(
        `/_synapse/admin/v1/users/${encodeURIComponent(user)}/login`,
        { method: 'POST', body: { valid_until_ms: Date.now() + 600_000 } }
      )
      tokens.set(user, access_token)
    }
    return tokens.get(user)
  }
  const logoutAll = () =>
    Promise.all(
      [...tokens.values()].map(token =>
        call('/_matrix/client/v3/logout', {
          token,
          method: 'POST',
          body: {}
        }).catch(() => {})
      )
    )
  return { call, tokenOf, logoutAll }
}

const enc = encodeURIComponent
const directPath = user =>
  `/_matrix/client/v3/user/${enc(user)}/account_data/m.direct`

/** Events of the given types, newest first, from the admin messages API. */
async function events(api, roomId, types) {
  const found = []
  let from
  for (;;) {
    const filter = types ? enc(JSON.stringify({ types })) : ''
    const page = await api
      .call(
        `/_synapse/admin/v1/rooms/${enc(roomId)}/messages?dir=b&limit=500${filter && `&filter=${filter}`}` +
          (from ? `&from=${enc(from)}` : '')
      )
      .catch(err => {
        if (err.message.endsWith(': 404')) return { chunk: [] }
        throw err
      })
    found.push(...page.chunk)
    if (!page.end || page.chunk.length === 0) return found
    from = page.end
  }
}

async function roomListing(api) {
  const rooms = []
  for (let from = 0; from !== undefined;) {
    const page = await api.call(
      `/_synapse/admin/v1/rooms?limit=100&from=${from}`
    )
    rooms.push(...page.rooms)
    from = page.next_batch
  }
  return rooms
}

async function readDirect(api, user, viaToken) {
  const get = viaToken
    ? async () => api.call(directPath(user), { token: await api.tokenOf(user) })
    : async () =>
        (await api.call(`/_synapse/admin/v1/users/${enc(user)}/accountdata`))
          .account_data.global['m.direct']
  return (
    (await get().catch(err => {
      if (/: 404$/.test(err.message)) return {}
      throw err
    })) ?? {}
  )
}

// --- plan ------------------------------------------------------------------

async function isPlain(api, roomId) {
  const { state } = await api.call(
    `/_synapse/admin/v1/rooms/${enc(roomId)}/state`
  )
  if (!state.every(e => PLAIN_STATE.has(e.type))) return false
  // Any event that is not state (hangup, reaction, custom…) makes it not empty
  const all = await events(api, roomId)
  return all.every(e => e.state_key !== undefined)
}

const pairKey = users => [...users].sort().join(' | ')

async function plan(api, { serverName, listener, onlyA, users }) {
  const rows = []
  const pairs = new Map()
  const directs = new Map()
  const direct = async user =>
    directs.get(user) ??
    directs.set(user, await readDirect(api, user, false)).get(user)
  for (const room of await roomListing(api)) {
    if (room.joined_members > 2) continue
    const roomId = room.room_id
    const { state } = await api.call(
      `/_synapse/admin/v1/rooms/${enc(roomId)}/state`
    )
    // --users REGEX: a pilot on some accounts; the other rooms are not even listed
    const ids = state
      .filter(e => e.type === 'm.room.member')
      .map(e => e.state_key)
    if (users && !ids.some(u => users.test(u))) continue
    const invites = await events(api, roomId, ['m.room.member'])
    const pair = state
      .filter(
        e =>
          e.type === 'm.room.member' &&
          ['join', 'invite'].includes(e.content?.membership)
      )
      .map(e => e.state_key)
    // Already a direct message only when EVERY local member lists it under
    // the other one; a room listed on one side still needs its other side
    const locals = pair.filter(u => u.endsWith(`:${serverName}`))
    let alreadyDirect = locals.length > 0
    for (const user of locals) {
      const other = pair.find(u => u !== user)
      alreadyDirect &&= ((await direct(user))[other] ?? []).includes(roomId)
    }
    const history = {
      everHadThirdMember: invites.some(
        e =>
          ['join', 'invite'].includes(e.content?.membership) &&
          !pair.includes(e.state_key)
      ),
      originalInviteIsDirect: invites.some(
        e => e.content?.membership === 'invite' && e.content?.is_direct === true
      ),
      alreadyDirect
    }
    const result = classify(state, history, { onlyA, listener })
    if (result.kind === 'skip') {
      rows.push({ roomId, action: `skip:${result.reason}` })
      continue
    }
    const key = pairKey(result.users)
    const list = pairs.get(key) ?? { users: result.users, rooms: [] }
    list.rooms.push({ roomId, class: result.kind })
    pairs.set(key, list)
  }
  for (const { users, rooms } of pairs.values()) {
    const locals = users.filter(u => u.endsWith(`:${serverName}`))
    // A direct message that already exists for the pair competes too
    for (const user of locals) {
      const other = users.find(u => u !== user)
      for (const roomId of (await direct(user))[other] ?? []) {
        if (rooms.some(r => r.roomId === roomId)) continue
        // A room one of them left is stale: it does not compete
        const { state } = await api
          .call(`/_synapse/admin/v1/rooms/${enc(roomId)}/state`)
          .catch(() => ({ state: [] }))
        const inside = state
          .filter(
            e =>
              e.type === 'm.room.member' &&
              ['join', 'invite'].includes(e.content?.membership)
          )
          .map(e => e.state_key)
        if (users.every(u => inside.includes(u)))
          rooms.push({ roomId, class: 'DM' })
      }
    }
    for (const r of rooms) {
      const msgs = await events(api, r.roomId, MESSAGE_TYPES)
      r.messageCount = msgs.length
      r.lastTs = msgs[0]?.origin_server_ts ?? 0
    }
    const { canonical } = pickCanonical(rooms)
    const has = async (user, roomId) =>
      ((await direct(user))[users.find(u => u !== user)] ?? []).includes(roomId)
    for (const r of rooms) {
      const isCanonical = r === canonical
      const state = await Promise.all(locals.map(u => has(u, r.roomId)))
      r.users = users
      r.canonical = isCanonical
      r.action = isCanonical
        ? state.every(Boolean)
          ? 'ok'
          : 'add'
        : state.some(Boolean)
          ? 'archive:remove'
          : 'archive'
      if (!isCanonical && r.messageCount === 0)
        r.empty = await isPlain(api, r.roomId)
    }
    rows.push(...rooms)
  }
  return rows
}

function print(rows, csv) {
  const head = [
    'pair',
    'room',
    'class',
    'members',
    'messageCount',
    'canonical',
    'action'
  ]
  const lines = rows.map(r => [
    r.users ? pairKey(r.users) : '',
    r.roomId,
    r.class ?? '',
    r.users?.length ?? '',
    r.messageCount ?? '',
    r.canonical ? 'yes' : '',
    r.action
  ])
  const sep = csv ? ',' : '\t'
  const cell = csv ? v => `"${String(v).replaceAll('"', '""')}"` : String
  for (const line of [head, ...lines]) console.info(line.map(cell).join(sep))
}

// --- apply -----------------------------------------------------------------

async function applyDirect(api, user, ops, backupDir) {
  const before = await readDirect(api, user, true)
  const merged = ops.reduce(
    (m, { other, add, remove }) => mergeDirect(m, other, add, remove),
    before
  )
  const sorted = o => JSON.stringify(Object.entries(o).sort())
  if (sorted(merged) === sorted(before)) return
  writeFileSync(
    join(backupDir, `${user.replace(/[^\w@.-]/g, '_')}-${Date.now()}.json`),
    JSON.stringify(before, null, 2)
  )
  const token = await api.tokenOf(user)
  for (let attempt = 1; attempt <= 3; attempt++) {
    let next = await readDirect(api, user, true)
    for (const { other, add, remove } of ops)
      next = mergeDirect(next, other, add, remove)
    await api.call(directPath(user), { token, method: 'PUT', body: next })
    const after = await readDirect(api, user, true)
    const ok = ops.every(
      ({ other, add, remove }) =>
        add.every(id => after[other]?.includes(id)) &&
        remove.every(id => !after[other]?.includes(id))
    )
    if (ok) return
  }
  throw new Error(`m.direct of ${user}: entry missing after 3 tries`)
}

async function apply(api, rows, { serverName, backupDir, forgetEmpty }) {
  const perUser = new Map()
  const op = (user, other) => {
    const ops = perUser.get(user) ?? new Map()
    perUser.set(user, ops)
    const o = ops.get(other) ?? { other, add: [], remove: [] }
    ops.set(other, o)
    return o
  }
  for (const r of rows) {
    if (!r.users) continue
    for (const user of r.users) {
      if (!user.endsWith(`:${serverName}`)) {
        console.warn(`${user} is on another server: its side is left alone`)
        continue
      }
      const other = r.users.find(u => u !== user)
      if (r.canonical) op(user, other).add.push(r.roomId)
      else op(user, other).remove.push(r.roomId)
    }
  }
  mkdirSync(backupDir, { recursive: true })
  for (const [user, ops] of perUser) {
    try {
      await applyDirect(api, user, [...ops.values()], backupDir)
    } catch (err) {
      console.warn(user, err.message)
    }
  }
  if (!forgetEmpty) return
  for (const r of rows.filter(r => r.empty)) {
    for (const user of r.users.filter(u => u.endsWith(`:${serverName}`))) {
      const token = await api.tokenOf(user)
      const base = `/_matrix/client/v3/rooms/${enc(r.roomId)}`
      const { state } = await api.call(
        `/_synapse/admin/v1/rooms/${enc(r.roomId)}/state`
      )
      const member = state.find(
        e => e.type === 'm.room.member' && e.state_key === user
      )
      for (const step of member?.content?.membership === 'leave'
        ? ['forget']
        : ['leave', 'forget']) {
        await api
          .call(`${base}/${step}`, { token, method: 'POST', body: {} })
          .catch(err => console.warn(r.roomId, user, step, err.message))
      }
    }
  }
}

async function main() {
  const { SYNAPSE_URL, ADMIN_TOKEN, SERVER_NAME, LISTENER } = process.env
  const args = process.argv.slice(2)
  const flag = name => args.includes(name)
  const backupDir = args[args.indexOf('--backup-dir') + 1]
  if (
    !SYNAPSE_URL ||
    !ADMIN_TOKEN ||
    !SERVER_NAME ||
    !LISTENER?.startsWith('@')
  ) {
    console.error(
      'SYNAPSE_URL, ADMIN_TOKEN, SERVER_NAME and LISTENER are required'
    )
    process.exit(2)
  }
  if (flag('--apply') && !(args.includes('--backup-dir') && backupDir)) {
    console.error('--apply needs --backup-dir DIR')
    process.exit(2)
  }
  const api = makeApi(SYNAPSE_URL, ADMIN_TOKEN)
  try {
    const rows = await plan(api, {
      serverName: SERVER_NAME,
      listener: LISTENER,
      onlyA: flag('--only-a'),
      users: args.includes('--users')
        ? new RegExp(args[args.indexOf('--users') + 1])
        : undefined
    })
    // A skipped room that is a direct message already shows in its pair
    const shown = rows.filter(
      r =>
        r.action !== 'skip:already_direct' ||
        !rows.some(o => o !== r && o.roomId === r.roomId)
    )
    print(shown, flag('--csv'))
    const skips = {}
    for (const r of shown.filter(r => r.action.startsWith('skip:'))) {
      skips[r.action.slice(5)] = (skips[r.action.slice(5)] ?? 0) + 1
    }
    const summary = {
      pairsToMigrate: shown.filter(r => r.canonical && r.action === 'add')
        .length,
      archivedWithMessages: shown.filter(
        r => r.canonical === false && r.messageCount > 0
      ).length,
      emptyToLeave: shown.filter(r => r.empty).length,
      skipped: skips
    }
    ;(flag('--csv') ? console.warn : console.info)(
      '# summary',
      JSON.stringify(summary)
    )
    if (flag('--apply')) {
      await apply(api, rows, {
        serverName: SERVER_NAME,
        backupDir,
        forgetEmpty: flag('--forget-empty')
      })
    }
  } finally {
    await api.logoutAll()
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  await main()
}
