// Alice in a real (headed) Chromium, Bob in Chromium with fake devices
// (e2e/tests/bob-in-a-call.mjs): the manual scenarios of the calls through
// ToM and Meet, with a screenshot at each step. Run from e2e/:
//   node ../scratchpad/alice-live.mjs <app url> <shots dir>
import { spawn, execSync } from 'node:child_process'
import { createInterface } from 'node:readline'

import { chromium } from 'playwright-core'

const [baseUrl, shots] = process.argv.slice(2)
const HS = 'http://127.0.0.1:8008'
const COMPOSE = 'docker compose -f docker/docker-compose.yaml'
const log = (...parts) => console.log(new Date().toISOString().slice(11, 19), ...parts)
let shotIndex = 0
const shot = async (page, name) => {
  shotIndex += 1
  const file = `${shots}/${String(shotIndex).padStart(2, '0')}-${name}.png`
  await page.screenshot({ path: file })
  log('shot', file)
}

// --- Bob: the e2e script, read line by line -------------------------------
function bob(roomId, user = 'bob') {
  const child = spawn(
    process.execPath,
    ['tests/bob-in-a-call.mjs', baseUrl, roomId, user],
    { stdio: ['ignore', 'pipe', 'inherit'] }
  )
  const state = { tiles: 0, recording: false, hands: [], joined: false }
  const joined = new Promise((resolve, reject) => {
    createInterface({ input: child.stdout }).on('line', line => {
      if (line === 'JOINED') {
        state.joined = true
        resolve()
      } else if (line.startsWith('TILES ')) state.tiles = Number(line.slice(6))
      else if (line.startsWith('RECORDING ')) state.recording = line === 'RECORDING on'
      else if (line.startsWith('HAND ')) {
        const names = line.slice(5)
        state.hands = names === 'off' ? [] : names.split('|')
      } else if (line.startsWith('FAILED')) reject(new Error(line))
    })
    child.on('exit', code => reject(new Error(`bob exited ${code}`)))
  })
  return { state, joined, stop: () => child.kill('SIGTERM') }
}

const until = async (what, check, ms = 30_000) => {
  const deadline = Date.now() + ms
  while (Date.now() < deadline) {
    if (await check()) {
      log('ok  ', what)
      return
    }
    await new Promise(resolve => setTimeout(resolve, 500))
  }
  throw new Error(`timeout: ${what}`)
}

// --- rooms of the demo, by name ------------------------------------------
const json = async (url, init) => (await fetch(url, init)).json()
const login = await json(`${HS}/_matrix/client/v3/login`, {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ type: 'm.login.password', identifier: { type: 'm.id.user', user: 'bob' }, password: 'password' })
})
const auth = { authorization: `Bearer ${login.access_token}`, 'content-type': 'application/json' }
const roomNamed = async (name, encrypted = false) => {
  const rooms = await json(`${HS}/_matrix/client/v3/joined_rooms`, { headers: auth })
  for (const id of rooms.joined_rooms) {
    const r = await fetch(`${HS}/_matrix/client/v3/rooms/${encodeURIComponent(id)}/state/m.room.name`, { headers: auth })
    const n = r.ok ? (await r.json()).name : ''
    if (n === name) return id
  }
  // Make it: alice creates, bob joins
  const alice = await json(`${HS}/_matrix/client/v3/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ type: 'm.login.password', identifier: { type: 'm.id.user', user: 'alice' }, password: 'password' })
  })
  const created = await json(`${HS}/_matrix/client/v3/createRoom`, {
    method: 'POST',
    headers: { authorization: `Bearer ${alice.access_token}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      name,
      invite: ['@bob:localhost'],
      power_level_content_override: { events: { 'org.matrix.msc3401.call.member': 0 } },
      ...(encrypted && {
        is_direct: true,
        initial_state: [{ type: 'm.room.encryption', state_key: '', content: { algorithm: 'm.megolm.v1.aes-sha2' } }]
      })
    })
  })
  await fetch(`${HS}/_matrix/client/v3/join/${encodeURIComponent(created.room_id)}`, { method: 'POST', headers: auth, body: '{}' })
  return created.room_id
}

// --- Alice ---------------------------------------------------------------
const browser = await chromium.launch({ headless: false, args: ['--window-size=1280,900'] })
const page = await (await browser.newContext({ viewport: { width: 1280, height: 860 } })).newPage()
const tid = id => page.getByTestId(id)
const encryptedFlag = () => page.evaluate(() => document.querySelector('[data-testid="call-stage"]')?.dataset.encrypted)
const bobVideoDecoded = () =>
  page.evaluate(() =>
    [...document.querySelectorAll('[data-testid="call-tile"]')].some(tile => {
      const video = tile.querySelector('video')
      return tile.textContent?.includes('bob') && video !== null && video.videoWidth > 0
    })
  )
const audioFlows = () => page.evaluate(() => [...document.querySelectorAll('audio')].some(a => !a.paused && a.readyState >= 2))

const answerAndJoin = async () => {
  await until('incoming call banner', () => tid('incoming-call').isVisible().catch(() => false), 60_000)
  await shot(page, 'incoming-call')
  await tid('answer-call').click()
  await until('in the call', () => tid('call-stage').isVisible().catch(() => false), 60_000)
}

try {
  await page.goto(baseUrl)
  await tid('sign-in').click()
  await page.getByLabel('Email Address').fill('alice@twake.test')
  await page.getByLabel('Password').fill('password')
  await page.getByRole('button', { name: 'Login' }).click()
  await until('signed in', () => tid('room-list').isVisible().catch(() => false), 120_000)
  await shot(page, 'signed-in')

  // ---- A. channel: ring, media, recording, hand, captions ----------------
  log('--- A. channel ---')
  const channel = await roomNamed('Live channel')
  const bobA = bob(channel)
  await bobA.joined
  await answerAndJoin()
  await until('2 tiles', async () => (await tid('call-tile').count()) === 2)
  await until("bob's video decoded", bobVideoDecoded)
  await until("bob's sound flows", audioFlows)
  log('encrypted flag:', await encryptedFlag())
  await shot(page, 'A-in-call')

  await tid('call-hand').click()
  await until('hand on own tile', async () => (await tid('call-stage').textContent())?.includes('hand raised'))
  await until('bob sees the hand', () => bobA.state.hands.some(n => n.includes('alice')))
  await shot(page, 'A-hand-raised')
  await tid('call-hand').click()
  await until('hand lowered for bob', () => bobA.state.hands.length === 0)

  await tid('call-subtitles').click()
  await until('captions on', async () => (await tid('call-subtitles').getAttribute('aria-pressed')) === 'true')
  await tid('call-transcription').click()
  await until('transcription on', async () => (await tid('call-transcription').getAttribute('aria-pressed')) === 'true')
  log('errors shown:', await tid('call-error').count())

  await tid('call-record').click()
  await until('recording badge (LiveKit)', () => tid('call-recording').isVisible().catch(() => false), 60_000)
  await until('bob sees the recording', () => bobA.state.recording, 60_000)
  await shot(page, 'A-recording')
  await tid('call-record').click()
  await until('recording stopped', async () => (await tid('call-recording').count()) === 0, 60_000)
  await tid('leave-call').click()
  await until('left', async () => (await tid('call-stage').count()) === 0)
  bobA.stop()

  // ---- B. encrypted direct room -----------------------------------------
  log('--- B. encrypted DM ---')
  const dm = await roomNamed('Live private', true)
  const bobB = bob(dm)
  await bobB.joined
  await answerAndJoin()
  await until('2 tiles', async () => (await tid('call-tile').count()) === 2)
  await until("bob's video decoded (E2EE)", bobVideoDecoded)
  await until("bob's sound flows (E2EE)", audioFlows)
  const flag = await encryptedFlag()
  log('encrypted flag:', flag, '| Meet controls:', await tid('call-record').count(), await tid('call-hand').count())
  if (flag !== 'true') throw new Error('the direct room call is not encrypted')
  await shot(page, 'B-encrypted-call')
  await tid('leave-call').click()
  await until('left', async () => (await tid('call-stage').count()) === 0)
  bobB.stop()

  // ---- C. two devices of Bob ---------------------------------------------
  log('--- C. two devices ---')
  const devices = await roomNamed('Live devices')
  const laptop = bob(devices)
  const phone = bob(devices)
  await Promise.all([laptop.joined, phone.joined])
  await answerAndJoin()
  await until('3 tiles', async () => (await tid('call-tile').count()) === 3)
  await new Promise(resolve => setTimeout(resolve, 5000))
  log('bob devices still in:', laptop.state.tiles, phone.state.tiles)
  await shot(page, 'C-two-devices')
  await tid('leave-call').click()
  await until('left', async () => (await tid('call-stage').count()) === 0)
  laptop.stop()
  phone.stop()

  // ---- D. Meet down: degraded mode ---------------------------------------
  log('--- D. Meet stopped ---')
  execSync(`${COMPOSE} stop meet`, { stdio: 'ignore' })
  try {
    const degraded = await roomNamed('Live degraded')
    const bobD = bob(degraded)
    await bobD.joined
    await answerAndJoin()
    await until('2 tiles (ToM signs itself)', async () => (await tid('call-tile').count()) === 2)
    await until("bob's video decoded (degraded)", bobVideoDecoded)
    await tid('call-record').click()
    await until('Meet error shown', () => tid('call-error').isVisible().catch(() => false), 30_000)
    log('error text:', await tid('call-error').textContent())
    await shot(page, 'D-degraded-meet-error')
    await tid('leave-call').click()
    await until('left', async () => (await tid('call-stage').count()) === 0)
    bobD.stop()
  } finally {
    execSync(`${COMPOSE} start meet`, { stdio: 'ignore' })
  }
  log('ALL SCENARIOS PASSED')
} catch (error) {
  await shot(page, 'FAILURE').catch(() => undefined)
  log('FAILED', String(error))
  process.exitCode = 1
} finally {
  await browser.close()
}
