// Posts a feature video (m.video with its thumbnail) to the release-notes rooms.
// node scripts/post-release-video.mjs <file.mp4> <caption> <width> <height> <durationMs> [--send]   (ONLY=dev|ng for one room)
// The thumbnail (info.thumbnail_url) is the first frame, taken by ffmpeg: without it clients show a black box.
/* eslint-disable no-console -- a script run by hand reports on the console */
import { execFileSync } from 'node:child_process'
import { readFileSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'

import { ROOMS, assertClearRoom, readConfig } from './release-rooms.mjs'
const [file, caption, w, h, dur, send] = process.argv.slice(2)
const thumbPath = join(tmpdir(), `thumb-${Date.now()}.jpg`)
execFileSync('ffmpeg', [
  '-y',
  '-loglevel',
  'error',
  '-i',
  file,
  '-frames:v',
  '1',
  '-vf',
  'scale=800:-2',
  '-q:v',
  '4',
  thumbPath
])
const thumb = readFileSync(thumbPath)
const tw = 800,
  th = Math.round((800 * Number(h)) / Number(w) / 2) * 2
const info = {
  mimetype: 'video/mp4',
  size: statSync(file).size,
  w: Number(w),
  h: Number(h),
  duration: Number(dur)
}
console.log(
  basename(file),
  info,
  JSON.stringify(caption),
  'thumbnail',
  thumbPath
)
const only = process.env.ONLY
const targets = ROOMS.filter(
  r => !only || (only === 'dev') === (r.config === 'config-dev.json')
)
for (const { config, room } of targets)
  await assertClearRoom(readConfig(config), room)
if (send !== '--send') process.exit(0)
for (const { config, room } of targets) {
  const cfg = readConfig(config)
  const auth = { authorization: `Bearer ${cfg.access_token}` }
  const upload = async (bytes, name, type) =>
    (
      await (
        await fetch(
          `${cfg.homeserver}/_matrix/media/v3/upload?filename=${encodeURIComponent(name)}`,
          {
            method: 'POST',
            headers: { ...auth, 'content-type': type },
            body: bytes
          }
        )
      ).json()
    ).content_uri
  const url = await upload(readFileSync(file), basename(file), 'video/mp4')
  const thumbnail_url = await upload(thumb, 'thumbnail.jpg', 'image/jpeg')
  if (!url || !thumbnail_url) {
    console.log(room, 'upload failed')
    continue
  }
  const content = {
    msgtype: 'm.video',
    body: caption,
    filename: basename(file),
    url,
    info: {
      ...info,
      thumbnail_url,
      thumbnail_info: {
        mimetype: 'image/jpeg',
        size: thumb.length,
        w: tw,
        h: th
      }
    }
  }
  const r = await fetch(
    `${cfg.homeserver}/_matrix/client/v3/rooms/${encodeURIComponent(room)}/send/m.room.message/video-${Date.now()}`,
    {
      method: 'PUT',
      headers: { ...auth, 'content-type': 'application/json' },
      body: JSON.stringify(content)
    }
  )
  console.log(room, r.status, await r.text())
}
