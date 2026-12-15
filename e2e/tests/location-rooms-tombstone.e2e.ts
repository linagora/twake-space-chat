// Parity with the Flutter client: a place shared by another client, a room
// linked after « # » in the composer, and a room that was upgraded.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import {
  aliceUpgradesRoom,
  bobReadsLastContent,
  bobSharesLocation,
  createRoom,
  createUnnamedRoomWithBob
} from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('a place shared by another client links to OpenStreetMap', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Place ${stamp}`
  const roomId = await createRoom(name, 'Where are we meeting?')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  await bobSharesLocation(roomId, `Eiffel Tower ${stamp}`, 'geo:48.8584,2.2945')

  const place = screen
    .getByTestId('message')
    .filter({ hasText: `Eiffel Tower ${stamp}` })
  await expect(place.getByTestId('message-location')).toHaveAttribute(
    'href',
    'https://www.openstreetmap.org/?mlat=48.8584&mlon=2.2945#map=16/48.8584/2.2945'
  )
  await expect(place.getByTestId('message-location')).toHaveText(
    'Open in OpenStreetMap'
  )
})

test('a room picked after « # » is linked and opens in the app, never a conversation with people (D502)', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const alias = `target${stamp}`
  await createRoom(`Target ${stamp}`, `Root of the target ${stamp}`, [], {
    alias
  })
  const roomId = await createRoom(`Linker ${stamp}`, 'Which room?')
  await createUnnamedRoomWithBob(`Peer${stamp}`)
  await signIn({ app, browser, screen })
  await openRoom({ screen }, `Linker ${stamp}`)
  const input = screen.getByTestId('composer-input')

  // A room named after its members is a conversation with people: not offered
  await expect(
    screen.getByTestId('room-row').filter({ hasText: `Peer${stamp}` })
  ).toBeVisible({ timeout: 30_000 })
  await input.fill(`#Peer${stamp}`)
  await expect(screen.getByTestId('room-suggestion')).toHaveCount(0)

  await input.fill(`#target${stamp}`)
  await expect(screen.getByTestId('room-suggestion')).toContainText(
    `Target ${stamp}`
  )
  await input.press('Enter')
  await expect(input).toHaveText(`#${alias}:localhost `)
  await input.fill(`see #${alias}:localhost ${stamp}`)
  await screen.getByTestId('composer-send').click()

  const sent = screen.getByTestId('message').filter({ hasText: stamp })
  const link = sent.getByRole('link', { name: `#${alias}:localhost` })
  await expect(link).toHaveAttribute(
    'href',
    `https://matrix.to/#/%23${alias}%3Alocalhost`
  )
  // Other clients get the same link, and nobody is notified
  const content = await bobReadsLastContent(roomId)
  expect(content['m.mentions']).toEqual({})
  expect(String(content.formatted_body)).toContain(
    `https://matrix.to/#/%23${alias}%3Alocalhost`
  )

  await link.click()
  await expect(screen.getByTestId('timeline')).toContainText(
    `Root of the target ${stamp}`
  )
})

test('an upgraded room gives its composer to a button to the new room', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Upgrade ${stamp}`
  const roomId = await createRoom(name, `Old root ${stamp}`)
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  await expect(screen.getByTestId('composer-input')).toBeVisible()

  await aliceUpgradesRoom(roomId)

  const notice = screen.getByTestId('room-replaced')
  await expect(notice).toContainText('This room has been replaced.')
  await expect(screen.getByTestId('composer-input')).toHaveCount(0)

  await notice.getByRole('button', { name: 'Open the new room' }).click()
  // The new room carries the name and the creation of the old one
  await expect(screen.getByTestId('room-replaced')).toHaveCount(0)
  await expect(screen.getByTestId('composer-input')).toBeVisible()
  // The new room has taken the row of the old one (#462)
  await expect(
    screen.getByTestId('room-row').filter({ hasText: name })
  ).toHaveCount(1)

  // The new room leads back to the history of the old one (#462)
  const predecessor = screen.getByTestId('room-predecessor')
  await expect(predecessor).toContainText('This chat continues an older one.')
  await predecessor.getByRole('button', { name: 'See older messages' }).click()
  await expect(screen.getByTestId('timeline')).toContainText(
    `Old root ${stamp}`
  )
  await expect(screen.getByTestId('room-replaced')).toBeVisible()
})
