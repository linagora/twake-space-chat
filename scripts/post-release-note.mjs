// Posts a release note (Markdown file) to every release-notes room.
// node scripts/post-release-note.mjs <note.md>          → preview the HTML
// node scripts/post-release-note.mjs <note.md> --send   → send to all rooms
/* eslint-disable no-console -- a script run by hand reports on the console */
import { readFileSync } from 'node:fs'

import { micromark } from 'micromark'

import { ROOMS, assertClearRoom, readConfig } from './release-rooms.mjs'

const body = readFileSync(process.argv[2], 'utf8').trim() + '\n\n— CoolClaude'
const html = micromark(body)
  .replace(/<(\/?)h2>/g, '<$1h4>')
  .replace(/<(\/?)h3>/g, '<$1h5>')
  .replace(/>\s*\n\s*</g, '><')
  .trim()
for (const { config, room } of ROOMS)
  await assertClearRoom(readConfig(config), room)
if (process.argv[3] !== '--send') {
  console.log(html.slice(0, 600))
  process.exit(0)
}

for (const { config, room } of ROOMS) {
  const cfg = readConfig(config)
  const r = await fetch(
    `${cfg.homeserver}/_matrix/client/v3/rooms/${encodeURIComponent(room)}/send/m.room.message/note-${Date.now()}`,
    {
      method: 'PUT',
      headers: {
        authorization: `Bearer ${cfg.access_token}`,
        'content-type': 'application/json'
      },
      body: JSON.stringify({
        msgtype: 'm.text',
        body,
        format: 'org.matrix.custom.html',
        formatted_body: html
      })
    }
  )
  console.log(room, r.status, await r.text())
}
