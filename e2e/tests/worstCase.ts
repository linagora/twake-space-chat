// Worst-case data shaped as Matrix gives it (break-ui audit, report E, Emil
// skills audit asked by Clément, 2026-11-09): people with no display name
// (the app shows their Matrix id), with a 200-character name, in Arabic, a
// bot; and the checks of what the screen does with them. Each test makes its
// own people and rooms: the demo data stays as seeded.
import { type Browser } from '@e2e-dev/web'

import { login, registerStranger } from './rooms'

const HOMESERVER = 'http://127.0.0.1:8008'

/**
 * A localpart with no break opportunity (no hyphen, no space): a bridged or
 * federated account that shows as `@a_very_long…:localhost`, 80+ characters,
 * wider than a bubble or a line of a 360 px phone.
 */
export const LONG_LOCALPART =
  'a_very_long_localpart_of_a_bridged_user_on_a_federated_homeserver_'

/** A display name of 200 characters, with spaces, as people write them. */
export const LONG_NAME = 'Aleksandra Wiśniewska-Kowalczyk (Linagora — Product) '
  .repeat(4)
  .slice(0, 200)

/** A name with no break opportunity at all: one word of 120 characters. */
export const UNBREAKABLE = 'Benachrichtigungseinstellungen'.repeat(4)

async function call(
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
  const json = (await response.json()) as Record<string, unknown>
  if (!response.ok) throw new Error(`${path} ${JSON.stringify(json)}`)
  return json
}

export interface Person {
  userId: string
  token: string
}

/**
 * A new account named `displayName`; with null, none at all (Synapse clears
 * the name given at registration on an empty one): the app shows its id.
 */
export async function registerPerson(
  prefix: string,
  displayName: string | null
): Promise<Person> {
  const { strangerId, stranger } = await registerStranger(prefix)
  await call(
    'PUT',
    `/_matrix/client/v3/profile/${encodeURIComponent(strangerId)}/displayname`,
    stranger,
    { displayname: displayName ?? '' }
  )
  return { userId: strangerId, token: stranger }
}

/**
 * A room of alice where `people` joined after her invitation; named `name`,
 * or, with null, unnamed: then it goes by the name of the others.
 */
export async function aliceRoomWith(
  name: string | null,
  people: readonly Person[]
): Promise<string> {
  const alice = await login('alice')
  const roomId = (
    await call('POST', '/_matrix/client/v3/createRoom', alice, {
      ...(name !== null && { name }),
      invite: people.map(person => person.userId)
    })
  ).room_id as string
  for (const person of people)
    await call(
      'POST',
      `/_matrix/client/v3/join/${encodeURIComponent(roomId)}`,
      person.token,
      {}
    )
  return roomId
}

let sequence = 0

/** `person` sends an event of `type` to the room; its id. */
export async function sends(
  person: Person,
  roomId: string,
  type: string,
  content: Record<string, unknown>
): Promise<string> {
  sequence += 1
  const json = await call(
    'PUT',
    `/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/send/${type}/wc${String(Date.now())}${String(sequence)}`,
    person.token,
    content
  )
  return json.event_id as string
}

/** `person` writes `text`, in the thread of `threadId` when given; its id. */
export function says(
  person: Person,
  roomId: string,
  text: string,
  threadId?: string
): Promise<string> {
  return sends(person, roomId, 'm.room.message', {
    msgtype: 'm.text',
    body: text,
    ...(threadId && {
      'm.relates_to': { rel_type: 'm.thread', event_id: threadId }
    })
  })
}

/** `person` rings the room (MSC4075), as bobRings does for bob. */
export function rings(person: Person, roomId: string): Promise<string> {
  return sends(person, roomId, 'org.matrix.msc4075.rtc.notification', {
    notification_type: 'ring',
    sender_ts: Date.now(),
    lifetime: 90_000,
    'm.mentions': { room: true }
  })
}

/**
 * The elements `selector` matches that are wider inside than their box
 * (scrollWidth > clientWidth + 1): text that pushes out of a line, a
 * bubble, a dialog. Each as its test id and the two widths.
 */
export function overflowingAcross(
  browser: Browser,
  selector: string
): Promise<string[]> {
  return browser.evaluate((css: string) => {
    return Array.from(document.querySelectorAll(css))
      .filter(element => element.scrollWidth > element.clientWidth + 1)
      .map(
        element =>
          `${element.getAttribute('data-testid') ?? element.tagName} ${String(element.scrollWidth)} > ${String(element.clientWidth)}`
      )
  }, selector)
}

/**
 * Whether `text`, inside the first element of `rootSelector` that holds it,
 * is drawn whole where the user sees it: its glyphs inside every box above
 * it that clips (an ellipsis, a bubble), not cut away. False when absent.
 * `holding`: the root must also hold that text (one row among others that
 * hold `text` too).
 */
export function isTextInView(
  browser: Browser,
  rootSelector: string,
  text: string,
  holding = ''
): Promise<boolean> {
  return browser.evaluate(
    ([css, wanted, also]) => {
      const root = Array.from(document.querySelectorAll(css)).find(
        element =>
          (element.textContent ?? '').includes(wanted) &&
          (element.textContent ?? '').includes(also)
      )
      if (!root) return false
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const start = (node.textContent ?? '').indexOf(wanted)
        if (start < 0) continue
        const range = document.createRange()
        range.setStart(node, start)
        range.setEnd(node, start + wanted.length)
        const glyphs = range.getBoundingClientRect()
        let left = 0
        let right = window.innerWidth
        for (
          let box = node.parentElement;
          box && box !== document.body;
          box = box.parentElement
        ) {
          if (getComputedStyle(box).overflowX === 'visible') continue
          const rect = box.getBoundingClientRect()
          left = Math.max(left, rect.left)
          right = Math.min(right, rect.right)
        }
        return glyphs.left >= left - 1 && glyphs.right <= right + 1
      }
      return false
    },
    [rootSelector, text, holding]
  )
}

/**
 * The `text-transform` of the first letter of the elements of `selector`
 * whose text starts with `start`: « uppercase » for a name given its
 * capital (D209), « none » for an id left as it is (D383).
 */
export function firstLetterTransforms(
  browser: Browser,
  selector: string,
  start: string
): Promise<string[]> {
  return browser.evaluate(
    ([css, prefix]) =>
      Array.from(document.querySelectorAll(css))
        .filter(element => (element.textContent ?? '').startsWith(prefix))
        .map(
          element => getComputedStyle(element, '::first-letter').textTransform
        ),
    [selector, start]
  )
}

/**
 * The computed `direction` of the deepest element of `selector` whose text
 * is `text`, or that holds it: « rtl » for Arabic or Hebrew set apart by
 * `dir="auto"` or `<bdi>`; '' when none.
 */
export function directionOf(
  browser: Browser,
  selector: string,
  text: string
): Promise<string> {
  return browser.evaluate(
    ([css, wanted]) => {
      const holders = Array.from(document.querySelectorAll(css)).flatMap(
        root => [root, ...Array.from(root.querySelectorAll('*'))]
      )
      const deepest = holders
        .filter(element => (element.textContent ?? '').includes(wanted))
        .pop()
      return deepest ? getComputedStyle(deepest).direction : ''
    },
    [selector, text]
  )
}
