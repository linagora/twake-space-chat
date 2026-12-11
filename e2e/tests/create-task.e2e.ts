// « Create a task » in the menu of a message (ToM-Private#13): the form of
// Twake Tasks, a cozy-stack intent (`CREATE com.twake.tasks`, data `{ title,
// description }`) shown in a dialog of Chat, as « Schedule a meeting »
// (D672), prefilled with the message and its link. The stack of the
// workplace and the page of Tasks that serves the intent are stubs
// (`routeTwakeServices`), which speak cozy-interapp as the real ones do.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { createRoom } from './rooms'
import { INTENT, routeTwakeServices } from './twakeServices'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

// TWAKE_TASKS_URL: the `.env.js` of `routeTwakeServices` takes the place of
// the one of e2e.config.ts
const TASKS = 'https://tasks.twake.test'
const ENV = [`window.TWAKE_TASKS_URL = '${TASKS}'`]

type Fixtures = Parameters<Parameters<typeof test>[1]>[0]

/**
 * The form of Tasks served for the intent: shows the title and the
 * description it got, draws its own « Cancel » and « Save ».
 */
const tasksForm = (
  url: string
): string => `<!doctype html><html lang="en"><title>Twake Tasks</title><body><main><script>
let started = false
window.addEventListener('message', event => {
  const data = event.data
  if (started || !data || data.type || typeof data.title !== 'string') return
  started = true
  const main = document.querySelector('main')
  const heading = document.createElement('h1')
  heading.textContent = data.title
  const description = document.createElement('p')
  description.textContent = data.description
  const save = document.createElement('button')
  save.textContent = 'Save'
  save.onclick = () => parent.postMessage({ type: '${INTENT}:done', document: { id: 't1', key: 'CHAT-1', title: data.title || 'Task from the composer', url: '${url}' } }, '*')
  const cancel = document.createElement('button')
  cancel.textContent = 'Cancel'
  cancel.onclick = () => parent.postMessage({ type: '${INTENT}:cancel' }, '*')
  main.append(heading, description, save, cancel)
  parent.postMessage({ type: '${INTENT}:readyToUse' }, '*')
  parent.postMessage({ type: '${INTENT}:hideCross' }, '*')
})
parent.postMessage({ type: '${INTENT}:ready' }, '*')
</script></main></body></html>`

async function createTaskFrom(
  { screen }: Fixtures,
  text: string
): Promise<void> {
  const message = screen.getByTestId('message').filter({ hasText: text })
  await message.getByTestId('message-hover').hover()
  await message.getByTestId('message-more').click()
  await screen.getByRole('menuitem', { name: 'Create a task' }).click()
}

test('a user without an assistant creates a task from a message, in the form of Twake Tasks', async fixtures => {
  const { browser, screen } = fixtures
  const stamp = String(Date.now())
  const text = `Fix the login page ${stamp}`
  const services = await routeTwakeServices(
    browser,
    tasksForm(`${TASKS}/tasks/CHAT-1`),
    ENV
  )
  const roomId = await createRoom(`Task ${stamp}`, text)
  await signIn(fixtures)
  await openRoom(fixtures, `Task ${stamp}`)

  await createTaskFrom(fixtures, text)

  const tasks = browser.frameLocator('[data-testid="task-picker"] iframe')
  await expect(tasks.getByRole('heading', { name: text })).toBeVisible({
    timeout: 30_000
  })
  // Prefilled: the quote and the link back to the message
  await expect(tasks.getByRole('main')).toContainText(`> ${text}`)
  await expect(tasks.getByRole('main')).toContainText(
    `/rooms/${encodeURIComponent(roomId)}?event=`
  )
  expect(JSON.parse(services.intent)).toMatchObject({
    data: { attributes: { action: 'CREATE', type: 'com.twake.tasks' } }
  })
  // What is being written is not lost by Escape
  const dialog = screen.getByRole('dialog', { name: 'Create a task' })
  await browser.keyboard.press('Escape')
  await expect(dialog).toBeVisible()

  await tasks.getByRole('button', { name: 'Save' }).click()

  await expect(dialog).toHaveCount(0, { timeout: 15_000 })
  const link = screen.getByRole('link', { name: 'Open task' })
  await expect(link).toHaveAttribute('href', `${TASKS}/tasks/CHAT-1`)
  await expect(link).toHaveAttribute('target', '_blank')
})

test('a task created from the « + » of the composer is told to the room, with its link', async fixtures => {
  const { browser, screen } = fixtures
  const stamp = String(Date.now())
  const url = `${TASKS}/boards/b1?task=CHAT-1`
  await routeTwakeServices(browser, tasksForm(url), ENV)
  await createRoom(`Task message ${stamp}`, 'Hello')
  await signIn(fixtures)
  await openRoom(fixtures, `Task message ${stamp}`)

  await screen.getByTestId('composer-attach').click()
  await screen.getByTestId('composer-task').click()
  const tasks = browser.frameLocator('[data-testid="task-picker"] iframe')
  await tasks.getByRole('button', { name: 'Save' }).click()

  // The user's own message: the title, then the link of the task
  await expect(
    screen.getByTestId('message').filter({ hasText: 'Task from the composer' })
  ).toBeVisible({ timeout: 30_000 })
})
