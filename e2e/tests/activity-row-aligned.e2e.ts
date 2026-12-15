// The person of an Activity row is drawn as a row of Contacts (fb-activity-row):
// same avatar, same name and same secondary line, in both themes.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { signIn } from './flows'
import { bobInAliceAddressBook, bobMentionsAlice, createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

for (const scheme of ['light', 'dark'] as const) {
  test(`the avatar and the text of an Activity row are those of a Contacts row (${scheme})`, async ({
    app,
    browser,
    screen
  }) => {
    await browser.addInitScript((mode: string) => {
      localStorage.setItem('mui-mode', mode)
    }, scheme)
    const stamp = String(Date.now())
    const roomId = await createRoom(`Aligned ${stamp}`, `Hello ${stamp}`)
    await bobMentionsAlice(roomId, `alice, look ${stamp}`)
    // A row of Contacts to compare with, whatever ran before
    await bobInAliceAddressBook()
    await signIn({ app, browser, screen })

    // The avatar, the name and the line under it of the first row of a kind
    const measure = (testId: string, text: string | null): Promise<unknown> =>
      browser.evaluate(
        ([id, hasText]) => {
          const row = [
            ...document.querySelectorAll(`[data-testid="${id}"]`)
          ].find(
            each => hasText === null || each.textContent?.includes(hasText)
          )
          const box = row
            ?.querySelector('.MuiAvatar-root')
            ?.getBoundingClientRect()
          const texts = [
            ...(row?.querySelectorAll('.MuiTypography-root') ?? [])
          ]
          const type = (el: Element | undefined): unknown => {
            const style = el ? getComputedStyle(el) : null
            return {
              x: el?.getBoundingClientRect().x,
              fontSize: style?.fontSize,
              fontWeight: style?.fontWeight,
              letterSpacing: style?.letterSpacing,
              lineHeight: style?.lineHeight
            }
          }
          const button = row?.matches('.MuiListItemButton-root')
            ? row
            : row?.querySelector('.MuiListItemButton-root')
          const rect = button?.getBoundingClientRect()
          const pad = button ? getComputedStyle(button) : null
          return {
            button: {
              x: rect?.x,
              width: rect?.width,
              // The height is not compared: an Activity row may quote a message
              padding: pad?.padding,
              gap: pad?.columnGap,
              color: pad?.backgroundColor
            },
            avatar: {
              x: box?.x,
              width: box?.width,
              height: box?.height,
              top: (box?.y ?? 0) - (row?.getBoundingClientRect().y ?? 0)
            },
            name: type(texts[0]),
            // Contacts: the line under the name; Activity: the room
            under: type(texts[id === 'contact' ? 1 : 2])
          }
        },
        [testId, text]
      )

    await screen.getByTestId('nav-activity').click()
    const mention = screen
      .getByTestId('activity-mention')
      .filter({ hasText: stamp })
    await expect(mention).toBeVisible({ timeout: 30_000 })
    const inActivity = await measure('activity-mention', stamp)

    await screen.getByTestId('nav-contacts').click()
    await expect(screen.getByTestId('contact').first()).toBeVisible({
      timeout: 30_000
    })
    const inContacts = await measure('contact', null)

    expect(inActivity).toEqual(inContacts)
  })
}
