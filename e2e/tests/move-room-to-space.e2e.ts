// « Move to a Space » in the edit of a channel: a list of the spaces and
// sub-spaces, the room added to the one picked (m.space.child in the space,
// m.space.parent in the room), the former link removed, the join rules kept.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, openRoomEdit, showRoomInfo, signIn } from './flows'
import { login } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

const HOMESERVER = 'http://127.0.0.1:8008'

async function api(
  method: string,
  path: string,
  token: string,
  body?: unknown
): Promise<Record<string, unknown>> {
  const response = await fetch(HOMESERVER + path, {
    method,
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${token}`
    },
    body: body === undefined ? undefined : JSON.stringify(body)
  })
  return (await response.json()) as Record<string, unknown>
}

const state = (roomId: string, type: string, key: string, token: string) =>
  api(
    'GET',
    `/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/state/${type}/${encodeURIComponent(key)}`,
    token
  )

async function createSpace(
  token: string,
  name: string,
  parent?: string
): Promise<string> {
  const { room_id: id } = (await api(
    'POST',
    '/_matrix/client/v3/createRoom',
    token,
    { name, creation_content: { type: 'm.space' } }
  )) as { room_id: string }
  if (parent) {
    await api(
      'PUT',
      `/_matrix/client/v3/rooms/${encodeURIComponent(parent)}/state/m.space.child/${encodeURIComponent(id)}`,
      token,
      { via: ['localhost'] }
    )
    await api(
      'PUT',
      `/_matrix/client/v3/rooms/${encodeURIComponent(id)}/state/m.space.parent/${encodeURIComponent(parent)}`,
      token,
      { via: ['localhost'], canonical: true }
    )
  }
  return id
}

test('a user moves a channel to a sub-space, then out of any space', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const alice = await login('alice')
  const top = await createSpace(alice, `Move top ${stamp}`)
  const sub = await createSpace(alice, `Move sub ${stamp}`, top)
  const { room_id: roomId } = (await api(
    'POST',
    '/_matrix/client/v3/createRoom',
    alice,
    { name: `Move me ${stamp}` }
  )) as { room_id: string }
  const joinRule = (await state(roomId, 'm.room.join_rules', '', alice))
    .join_rule

  await signIn({ app, browser, screen })
  await openRoom({ screen }, `Move me ${stamp}`)
  await showRoomInfo({ screen })
  await openRoomEdit({ screen })

  await screen.getByRole('button', { name: 'Move to a Space' }).click()
  const dialog = screen.getByRole('dialog', { name: 'Move to a Space' })
  // The focus is on a row (the current one), not on the dialog itself
  await expect(async () => {
    const focused = await browser.evaluate(() => {
      const el = document.activeElement
      return {
        role: el?.getAttribute('role'),
        current: el?.getAttribute('aria-current')
      }
    })
    expect(focused).toEqual({ role: 'treeitem', current: 'true' })
  }).toPass({ timeout: 5_000 })
  // The sub-space sits one level under its space
  await expect(
    dialog.getByRole('treeitem', { name: `Move top ${stamp}` })
  ).toHaveAttribute('aria-level', '1')
  await expect(
    dialog.getByRole('treeitem', { name: `Move sub ${stamp}` })
  ).toHaveAttribute('aria-level', '2')
  await dialog.getByRole('treeitem', { name: `Move sub ${stamp}` }).click()

  await expect(async () => {
    expect((await state(sub, 'm.space.child', roomId, alice)).via).toEqual([
      'localhost'
    ])
    expect((await state(roomId, 'm.space.parent', sub, alice)).canonical).toBe(
      true
    )
  }).toPass({ timeout: 30_000 })
  // The access is not widened by the move
  expect((await state(roomId, 'm.room.join_rules', '', alice)).join_rule).toBe(
    joinRule
  )

  // The current parent is marked; « No space » removes the link
  await screen.getByRole('button', { name: 'Move to a Space' }).click()
  const again = screen.getByRole('dialog', { name: 'Move to a Space' })
  await expect(
    again.getByRole('treeitem', { name: `Move sub ${stamp}` })
  ).toHaveAttribute('aria-current', 'true')
  await again.getByRole('treeitem', { name: 'No space' }).click()

  await expect(async () => {
    expect(
      (await state(sub, 'm.space.child', roomId, alice)).via
    ).toBeUndefined()
    expect(
      (await state(roomId, 'm.space.parent', sub, alice)).via
    ).toBeUndefined()
  }).toPass({ timeout: 30_000 })
})

// Clément's screenshot (2026-11-17): with many Spaces the list was cut and
// could not scroll. It scrolls inside the dialog; title and close stay in view.
test('with many Spaces the list scrolls inside the dialog', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const alice = await login('alice')
  for (let i = 0; i < 25; i++)
    await createSpace(alice, `Crowd ${String(i).padStart(2, '0')} ${stamp}`)
  await api('POST', '/_matrix/client/v3/createRoom', alice, {
    name: `Move crowd ${stamp}`
  })

  await signIn({ app, browser, screen })
  await openRoom({ screen }, `Move crowd ${stamp}`)
  await showRoomInfo({ screen })
  await openRoomEdit({ screen })
  await screen.getByRole('button', { name: 'Move to a Space' }).click()
  const dialog = screen.getByRole('dialog', { name: 'Move to a Space' })
  await expect(dialog.getByRole('tree')).toBeVisible()

  await expect(async () => {
    const m = await browser.evaluate(() => {
      const dialogEl = document.querySelector('[role="dialog"]')
      const tree = dialogEl?.querySelector('[role="tree"]')
      const close = dialogEl?.querySelector('[data-testid="dialog-close"]')
      let zone = tree?.parentElement ?? null
      while (zone && zone !== dialogEl) {
        if (/auto|scroll/.test(getComputedStyle(zone).overflowY)) break
        zone = zone.parentElement
      }
      if (!dialogEl || !zone || zone === dialogEl || !close) return null
      const before = zone.scrollTop
      zone.scrollTop = zone.scrollHeight
      return {
        overflows: zone.scrollHeight > zone.clientHeight,
        scrolled: zone.scrollTop > before,
        dialogInViewport:
          dialogEl.getBoundingClientRect().height <= innerHeight,
        closeInViewport: close.getBoundingClientRect().top >= 0
      }
    })
    expect(m).toEqual({
      overflows: true,
      scrolled: true,
      dialogInViewport: true,
      closeInViewport: true
    })
  }).toPass({ timeout: 5_000 })
  // The last row, « No space », is reachable and the title stays visible
  await expect(dialog.getByRole('treeitem', { name: 'No space' })).toBeVisible()
  await expect(
    dialog.getByRole('heading', { name: 'Move to a Space' })
  ).toBeVisible()
})
