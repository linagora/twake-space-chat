// « / » at the start of a line of the composer also offers the app actions
// (Clément, 2026-12-09): « Schedule a meeting » and « Create a task » run the
// same action as the « + » and the menu of a message (the forms of Twake
// Calendar and Twake Tasks, cozy-stack intents played by `routeTwakeServices`),
// « /query » taken out of the field. The e2e stack gives no assistant, so
// « Create a task with the assistant » is asserted absent here; the menu of a
// message offers the form alone (with an assistant it offers both: unit specs).
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { createRoom } from './rooms'
import { INTENT, routeTwakeServices } from './twakeServices'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

// The `.env.js` of `routeTwakeServices` takes the place of the one of
// e2e.config.ts: both services are given again here
const CALENDAR = 'https://calendar.twake.test'
const TASKS = 'https://tasks.twake.test'
const ENV = [
  `window.TWAKE_CALENDAR_URL = '${CALENDAR}'`,
  `window.TWAKE_TASKS_URL = '${TASKS}'`
]

/** A form that answers the intent of Calendar, then of Tasks, and cancels. */
const FORM = `<!doctype html><html lang="en"><title>Twake</title><body><main><script>
let started = false
window.addEventListener('message', event => {
  const data = event.data
  if (started || !data || data.type) return
  started = true
  const main = document.querySelector('main')
  const heading = document.createElement('h1')
  heading.textContent = Array.isArray(data.attendees) ? 'New event' : 'New task'
  const cancel = document.createElement('button')
  cancel.textContent = 'Cancel'
  cancel.onclick = () => parent.postMessage({ type: '${INTENT}:cancel' }, '*')
  main.append(heading, cancel)
  parent.postMessage({ type: '${INTENT}:readyToUse' }, '*')
  parent.postMessage({ type: '${INTENT}:hideCross' }, '*')
})
parent.postMessage({ type: '${INTENT}:ready' }, '*')
</script></main></body></html>`

test('« / » lists the actions of the app, and « Schedule a meeting » opens the form of Calendar', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const services = await routeTwakeServices(browser, FORM, ENV)
  await createRoom(`Slash ${stamp}`, 'Hello')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, `Slash ${stamp}`)
  const input = screen.getByTestId('composer-input')

  await input.click()
  await browser.keyboard.type('/')

  const list = screen.getByRole('listbox')
  for (const name of [
    'Quote',
    'Schedule a meeting',
    'Create task',
    'Upload from device'
  ]) {
    await expect(list.getByRole('option', { name })).toBeVisible()
  }
  await expect(
    list.getByRole('option', { name: 'Create a task with the assistant' })
  ).toHaveCount(0)
  await browser.keyboard.type('sch')
  await screen.getByTestId('slash-action-meeting').click()

  await expect(
    screen.getByRole('dialog', { name: 'Schedule a meeting' })
  ).toBeVisible({ timeout: 30_000 })
  await expect(input).toHaveText('')
  expect(JSON.parse(services.intent)).toMatchObject({
    data: { attributes: { action: 'CREATE', type: 'io.cozy.calendar.events' } }
  })
})

test('« / » then « Create a task » opens the form of Tasks, empty, and the text typed stays', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const services = await routeTwakeServices(browser, FORM, ENV)
  await createRoom(`Slash task ${stamp}`, 'Hello')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, `Slash task ${stamp}`)
  const input = screen.getByTestId('composer-input')

  await input.click()
  await browser.keyboard.type('Remember the milk')
  await browser.keyboard.press('Shift+Enter')
  await browser.keyboard.type('/cre')
  await screen.getByTestId('slash-action-task').click()

  await expect(
    screen.getByRole('dialog', { name: 'Create a task' })
  ).toBeVisible({ timeout: 30_000 })
  await expect(
    browser
      .frameLocator('[data-testid="task-picker"] iframe')
      .getByRole('heading', { name: 'New task' })
  ).toBeVisible({ timeout: 30_000 })
  expect(JSON.parse(services.intent)).toMatchObject({
    data: { attributes: { action: 'CREATE', type: 'com.twake.tasks' } }
  })
  await expect(input).toContainText('Remember the milk')
  await expect(input).not.toContainText('/cre')
})

test('the menu of a message offers « Create a task », and no request to an assistant the user has not', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const text = `Fix the login page ${stamp}`
  await routeTwakeServices(browser, FORM, ENV)
  await createRoom(`Menu task ${stamp}`, text)
  await signIn({ app, browser, screen })
  await openRoom({ screen }, `Menu task ${stamp}`)

  const message = screen.getByTestId('message').filter({ hasText: text })
  await message.getByTestId('message-hover').hover()
  await message.getByTestId('message-more').click()

  await expect(screen.getByTestId('message-create-task')).toBeVisible()
  await expect(screen.getByTestId('assistant-task')).toHaveCount(0)
})

test('the « + » of the composer offers « Create a task » and opens the form of Tasks', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const services = await routeTwakeServices(browser, FORM, ENV)
  await createRoom(`Plus task ${stamp}`, 'Hello')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, `Plus task ${stamp}`)

  await screen.getByTestId('composer-attach').click()
  await screen.getByTestId('composer-task').click()

  await expect(
    screen.getByRole('dialog', { name: 'Create a task' })
  ).toBeVisible({ timeout: 30_000 })
  expect(JSON.parse(services.intent)).toMatchObject({
    data: { attributes: { action: 'CREATE', type: 'com.twake.tasks' } }
  })
})
