// Proves synapse-module/migrate-direct.mjs loses no data (account data, rooms, members) on the
// e2e Synapse only (127.0.0.1:8008), never a real server. Seeds its own users, migrates, compares.
// Run: e2e/scripts/start.sh first, then node e2e/scripts/prove-migrate-direct-no-loss.mjs
import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readdirSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const HS = 'http://127.0.0.1:8008'
if (!/^http:\/\/127\.0\.0\.1/.test(HS)) throw new Error('dev only')
const SCRIPT = fileURLToPath(
  new URL('../../synapse-module/migrate-direct.mjs', import.meta.url)
)
const enc = encodeURIComponent

async function call(method, path, token, body, soft) {
  const r = await fetch(HS + path, {
    method,
    headers: {
      'content-type': 'application/json',
      ...(token && { authorization: `Bearer ${token}` })
    },
    body: body && JSON.stringify(body)
  })
  const json = await r.json().catch(() => ({}))
  if (!r.ok) {
    if (soft) return { __status: r.status, ...json }
    throw new Error(`${method} ${path} ${r.status} ${JSON.stringify(json)}`)
  }
  return json
}
const login = async (user, password) =>
  (
    await call('POST', '/_matrix/client/v3/login', null, {
      type: 'm.login.password',
      identifier: { type: 'm.id.user', user },
      password
    })
  ).access_token

const admin = await login('tomadmin', 'tomadmin-password')
const run = Date.now().toString(36)
const tokens = {}
const id = n => `@prf${run}x${n}:localhost`
for (let n = 1; n <= 8; n++) {
  await call('PUT', `/_synapse/admin/v2/users/${enc(id(n))}`, admin, {
    password: 'password'
  })
  tokens[n] = await login(`prf${run}x${n}`, 'password')
}
let seq = 0
const send = (n, roomId, type, content) =>
  call(
    'PUT',
    `/_matrix/client/v3/rooms/${enc(roomId)}/send/${enc(type)}/${run}${seq++}`,
    tokens[n],
    content
  )
const talk = async (n, roomId, count, type = 'm.room.message') => {
  for (let i = 0; i < count; i++)
    await send(
      n,
      roomId,
      type,
      type === 'm.room.message'
        ? { msgtype: 'm.text', body: `message ${i}` }
        : { algorithm: 'm.megolm.v1.aes-sha2', ciphertext: `x${i}` }
    )
}
async function room(from, to, extra = {}, count = 0, type) {
  const { room_id } = await call(
    'POST',
    '/_matrix/client/v3/createRoom',
    tokens[from],
    { preset: 'private_chat', invite: [id(to)], ...extra }
  )
  await call('POST', `/_matrix/client/v3/join/${enc(room_id)}`, tokens[to], {})
  if (count) await talk(from, room_id, count, type)
  return room_id
}
const putDirect = (n, content) =>
  call(
    'PUT',
    `/_matrix/client/v3/user/${enc(id(n))}/account_data/m.direct`,
    tokens[n],
    content
  )

const R = {}
R.A = await room(1, 2, { is_direct: true }, 3)
R.B = await room(3, 4, {}, 4)
R.emptyDm = await room(3, 4, { is_direct: true })
R.named = await room(1, 3, { name: 'Project X' }, 2)
const three = await room(5, 6, {}, 2)
await call('POST', `/_matrix/client/v3/rooms/${enc(three)}/invite`, tokens[5], {
  user_id: id(7)
})
await call('POST', `/_matrix/client/v3/join/${enc(three)}`, tokens[7], {})
R.three = three
R.pairSmall = await room(1, 4, {}, 5)
R.pairBig = await room(1, 4, {}, 12)
R.encrypted = await room(
  7,
  8,
  {
    initial_state: [
      {
        type: 'm.room.encryption',
        state_key: '',
        content: { algorithm: 'm.megolm.v1.aes-sha2' }
      }
    ]
  },
  3,
  'm.room.encrypted'
)
// 7. pair 2&3: a room of 3 messages and a room with only a sticker and a poll
R.msgRoom = await room(2, 3, {}, 3)
R.pollOnly = await room(2, 3, {})
await send(2, R.pollOnly, 'm.sticker', {
  body: 'sticker',
  url: 'mxc://localhost/none',
  info: {}
})
await send(2, R.pollOnly, 'org.matrix.msc3381.poll.start', {
  'org.matrix.msc3381.poll.start': {
    question: { 'org.matrix.msc1767.text': 'q?' },
    kind: 'org.matrix.msc3381.poll.disclosed',
    max_selections: 1,
    answers: [
      { id: 'a', 'org.matrix.msc1767.text': 'a' },
      { id: 'b', 'org.matrix.msc1767.text': 'b' }
    ]
  },
  'org.matrix.msc1767.text': 'q?'
})
// 8. pair 5&8: a room of 2 messages and a room with only non-state custom events (reaction, custom type)
R.msgRoom58 = await room(5, 8, {}, 2)
R.customOnly = await room(5, 8, {})
await send(5, R.customOnly, 'm.call.hangup', {
  call_id: 'c1',
  version: '1',
  reason: 'user_hangup'
})
await send(5, R.customOnly, 'org.example.custom', { secret: 'do not lose me' })
// m.direct preset: emptyDm (both), pairSmall for user 1 only (to be swapped), an unrelated entry for users 1 and 7
await putDirect(3, { [id(4)]: [R.emptyDm] })
await putDirect(4, { [id(3)]: [R.emptyDm] })
await putDirect(1, {
  [id(4)]: [R.pairSmall],
  '@unrelated:localhost': ['!old:localhost']
})
await putDirect(7, { '@unrelated:localhost': ['!old2:localhost'] })
// non-direct account data of every user, global and per room
for (let n = 1; n <= 8; n++) {
  await call(
    'PUT',
    `/_matrix/client/v3/user/${enc(id(n))}/account_data/org.test.keep`,
    tokens[n],
    { n, text: 'keep ✓' }
  )
  await call(
    'PUT',
    `/_matrix/client/v3/user/${enc(id(n))}/rooms/${enc(R.msgRoom)}/account_data/org.test.roomkeep`,
    tokens[n],
    { n },
    true
  )
}
for (const n of [3, 4])
  await call(
    'PUT',
    `/_matrix/client/v3/user/${enc(id(n))}/rooms/${enc(R.emptyDm)}/account_data/org.test.roomkeep`,
    tokens[n],
    { n }
  )

// ---- snapshot ---------------------------------------------------------------
const stable = v =>
  Array.isArray(v)
    ? `[${v.map(stable)}]`
    : v && typeof v === 'object'
      ? `{${Object.keys(v)
          .sort()
          .map(k => JSON.stringify(k) + ':' + stable(v[k]))}}`
      : JSON.stringify(v)
const sha = s => createHash('sha256').update(s).digest('hex').slice(0, 16)
async function history(roomId) {
  const out = []
  let from
  for (;;) {
    const p = await call(
      'GET',
      `/_synapse/admin/v1/rooms/${enc(roomId)}/messages?dir=f&limit=100${from ? `&from=${enc(from)}` : ''}`,
      admin,
      null,
      true
    )
    if (p.__status) return { status: p.__status, events: out }
    out.push(...p.chunk)
    if (!p.end || !p.chunk.length) return { status: 200, events: out }
    from = p.end
  }
}
async function snap() {
  const s = { rooms: {}, users: {} }
  for (const [name, rid] of Object.entries(R)) {
    const h = await history(rid)
    s.rooms[name] = {
      status: h.status,
      events: h.events.map(e => ({
        id: e.event_id,
        type: e.type,
        hash: sha(
          stable({
            type: e.type,
            state_key: e.state_key,
            sender: e.sender,
            content: e.content,
            ts: e.origin_server_ts
          })
        )
      }))
    }
  }
  for (let n = 1; n <= 8; n++) {
    const ad = (
      await call(
        'GET',
        `/_synapse/admin/v1/users/${enc(id(n))}/accountdata`,
        admin
      )
    ).account_data
    const jr = (
      await call(
        'GET',
        `/_synapse/admin/v1/users/${enc(id(n))}/joined_rooms`,
        admin
      )
    ).joined_rooms
    s.users[n] = {
      global: ad.global ?? {},
      rooms: ad.rooms ?? {},
      joined: [...jr].sort()
    }
  }
  return s
}
const before = await snap()

// ---- run the migration ------------------------------------------------------
const backup = mkdtempSync(join(tmpdir(), 'mig-backup-'))
const common = {
  ...process.env,
  SYNAPSE_URL: HS,
  ADMIN_TOKEN: admin,
  SERVER_NAME: 'localhost',
  LISTENER: '@twake-assistant:localhost'
}
const dry = spawnSync('node', [SCRIPT, '--users', `^@prf${run}x`], {
  env: common,
  encoding: 'utf8'
})
const res = spawnSync(
  'node',
  [
    SCRIPT,
    '--apply',
    '--forget-empty',
    '--backup-dir',
    backup,
    '--users',
    `^@prf${run}x`
  ],
  { env: common, encoding: 'utf8' }
)
const after = await snap()

// ---- assertions -------------------------------------------------------------
const table = []
const check = (name, ok, detail = '') =>
  table.push([ok ? 'PASS' : 'FAIL', name, String(detail).slice(0, 200)])
const name2id = Object.fromEntries(Object.entries(R).map(([k, v]) => [v, k]))
const MSG = new Set([
  'm.room.message',
  'm.room.encrypted',
  'm.sticker',
  'm.poll.start',
  'org.matrix.msc3381.poll.start'
])

check('migration exit code 0 (apply)', res.status === 0, res.status)
console.info(
  '--- apply output ---\n' +
    res.stdout
      .split('\n')
      .map(l =>
        l
          .split('\t')
          .map(c => name2id[c] ?? c.replace(/@prf\w+x(\d):localhost/g, 'u$1'))
          .join('\t')
      )
      .join('\n') +
    res.stderr
)

for (const [name, b] of Object.entries(before.rooms)) {
  const a = after.rooms[name]
  const byId = new Map(a.events.map(e => [e.id, e]))
  const missing = b.events.filter(e => !byId.has(e.id))
  const changed = b.events.filter(
    e => byId.has(e.id) && byId.get(e.id).hash !== e.hash
  )
  const extra = a.events
    .filter(e => !b.events.some(x => x.id === e.id))
    .map(e => e.type)
  if (name === 'emptyDm') {
    const msgs = b.events.filter(e => MSG.has(e.type) || e.type === 'm.sticker')
    check(
      'emptyDm had zero message/encrypted/sticker/poll events',
      msgs.length === 0,
      `${b.events.length} events (state only): ${[...new Set(b.events.map(e => e.type))]}`
    )
  }
  check(
    `${name}: ${b.events.length} events all present, hashes identical`,
    !missing.length && !changed.length,
    `missing=${missing.length} changed=${changed.length} new-after=[${extra}] adminStatus ${b.status}->${a.status}`
  )
}
check(
  'emptyDm still readable by admin API after leave+forget',
  after.rooms.emptyDm.status === 200 &&
    after.rooms.emptyDm.events.length >= before.rooms.emptyDm.events.length,
  `status ${after.rooms.emptyDm.status}, ${after.rooms.emptyDm.events.length} events`
)

// m.direct
const exp = {
  1: {
    [id(2)]: [R.A],
    [id(4)]: [R.pairBig],
    '@unrelated:localhost': ['!old:localhost']
  },
  2: { [id(1)]: [R.A], [id(3)]: [R.msgRoom] },
  3: { [id(4)]: [R.B], [id(2)]: [R.msgRoom] },
  4: { [id(3)]: [R.B], [id(1)]: [R.pairBig] },
  5: { [id(8)]: [R.msgRoom58] },
  6: {},
  7: { [id(8)]: [R.encrypted], '@unrelated:localhost': ['!old2:localhost'] },
  8: { [id(7)]: [R.encrypted], [id(5)]: [R.msgRoom58] }
}
const norm = o =>
  stable(
    Object.fromEntries(
      Object.entries(o ?? {}).map(([k, v]) => [k, [...v].sort()])
    )
  )
const rid = new Map(Object.entries(name2id))
const lbl = o =>
  stable(
    Object.fromEntries(
      Object.entries(o ?? {}).map(([k, v]) => [
        k.replace(/@prf\w+x(\d):localhost/, 'u$1'),
        v.map(r => name2id[r] ?? r)
      ])
    )
  )
for (let n = 1; n <= 8; n++) {
  const b = before.users[n].global['m.direct'] ?? {},
    a = after.users[n].global['m.direct'] ?? {}
  check(
    `u${n} m.direct == planned`,
    norm(a) === norm(exp[n]),
    `before=${lbl(b)} after=${lbl(a)}`
  )
  const rest = u =>
    stable(
      Object.fromEntries(
        Object.entries(u.global).filter(([k]) => k !== 'm.direct')
      )
    )
  check(
    `u${n} other global account data byte-identical (${Object.keys(before.users[n].global).filter(k => k !== 'm.direct').length} keys)`,
    rest(before.users[n]) === rest(after.users[n])
  )
  const gone = Object.keys(before.users[n].rooms).filter(
    r => !after.users[n].rooms[r]
  )
  const same = stable(before.users[n].rooms) === stable(after.users[n].rooms)
  check(
    `u${n} room-level account data`,
    same || gone.every(r => r === R.emptyDm),
    same ? 'identical' : `dropped only for ${gone.map(r => name2id[r])}`
  )
  const lost = before.users[n].joined.filter(
    r => !after.users[n].joined.includes(r)
  )
  check(
    `u${n} joined rooms: only emptyDm left`,
    lost.every(r => r === R.emptyDm),
    `left=${lost.map(r => name2id[r])}`
  )
}
// backups
const files = readdirSync(backup)
const byUser = {}
for (const f of files)
  byUser[f.split('-')[0]] = JSON.parse(readFileSync(join(backup, f), 'utf8'))
for (let n = 1; n <= 8; n++) {
  const changed = norm(before.users[n].global['m.direct']) !== norm(exp[n])
  const b = byUser[id(n).replace(/[^\w@.-]/g, '_')]
  check(
    `u${n} backup ${changed ? 'exists' : 'absent (unchanged)'} and equals before m.direct`,
    changed ? b && norm(b) === norm(before.users[n].global['m.direct']) : !b,
    b ? lbl(b) : 'no file'
  )
}
// user reads history as DM
const rows = []
for (const [n, name] of [
  [1, 'A'],
  [2, 'A'],
  [3, 'B'],
  [4, 'B'],
  [1, 'pairBig'],
  [7, 'encrypted'],
  [2, 'pollOnly'],
  [5, 'customOnly']
]) {
  const t = await login(`prf${run}x${n}`, 'password')
  const m = await call(
    'GET',
    `/_matrix/client/v3/rooms/${enc(R[name])}/messages?dir=b&limit=100`,
    t,
    null,
    true
  )
  if (m.__status) {
    check(
      `u${n} as user reads ${name}`,
      false,
      `HTTP ${m.__status}: ${m.error}`
    )
    continue
  }
  const d = await call(
    'GET',
    `/_matrix/client/v3/user/${enc(id(n))}/account_data/m.direct`,
    t,
    null,
    true
  )
  const inDirect = Object.values(d).flat().includes(R[name])
  const msgs = m.chunk.filter(e => MSG.has(e.type)).length
  const expected = before.rooms[name].events.filter(e => MSG.has(e.type)).length
  check(
    `u${n} as user reads ${name}: ${msgs}/${expected} messages, in m.direct=${inDirect}`,
    msgs === expected &&
      (['A', 'B', 'pairBig', 'encrypted'].includes(name) ? inDirect : true)
  )
}
const t3 = await login(`prf${run}x3`, 'password')
const e = await call(
  'GET',
  `/_matrix/client/v3/rooms/${enc(R.emptyDm)}/messages?dir=b&limit=10`,
  t3,
  null,
  true
)
console.info(
  `(info) u3 reading emptyDm after leave+forget: HTTP ${e.__status ?? 200}`
)
console.info(
  '(info) customOnly pair: customOnly in m.direct of u5? no; was it left/forgotten?',
  JSON.stringify(
    Object.fromEntries(
      [5, 8].map(n => [`u${n}`, after.users[n].joined.includes(R.customOnly)])
    )
  ),
  '(joined still)'
)
console.info(
  '(info) pollOnly joined still:',
  [2, 3].map(n => after.users[n].joined.includes(R.pollOnly))
)
console.info(`\nRESULT\n` + table.map(r => r.join(' | ')).join('\n'))
console.info(
  `\n${table.filter(r => r[0] === 'FAIL').length} FAIL / ${table.length} checks; run=${run}`
)
