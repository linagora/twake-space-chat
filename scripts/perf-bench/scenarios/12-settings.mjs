// Settings: every section and the heavy controls (inventory section L).
import { APP } from '../lib.mjs'

const SECTIONS = [
  'account',
  'accounts',
  'notifications',
  'appearance',
  'shortcuts',
  'folders',
  'archive',
  'analytics',
  'security',
  'about'
]

/** The settings page, quiet, on its first section. */
async function openSettings(page, section = 'account') {
  await page.goto(`${APP}/settings/${section}`)
  await page.getByTestId(`settings-${section}`).waitFor({ timeout: 30_000 })
  await page.waitForTimeout(600)
}

export const scenarios = [
  {
    group: 'Settings',
    name: 'Open Settings (bottom bar): first section shown',
    async prepare({ page }) {
      await page.getByTestId('open-settings').click()
      await page.getByTestId('settings-account').waitFor({ timeout: 15_000 })
      await page.getByTestId('nav-chat').click()
    },
    run: ({ page, measure }) =>
      measure(() => page.getByTestId('open-settings').click(), {
        text: '[data-testid="settings-account"]',
        has: ''
      }),
    reset: ({ page }) => page.getByTestId('nav-chat').click()
  },
  ...SECTIONS.map(section => ({
    group: 'Settings',
    name: `Open the « ${section} » section`,
    async prepare({ page }) {
      // Start from another section, so that the click changes the page
      await openSettings(page, section === 'about' ? 'account' : 'about')
      // The section opened once, unmeasured: its lazy code; then away from it
      await page.getByTestId(`open-${section}`).click()
      await page.getByTestId(`settings-${section}`).waitFor({ timeout: 30_000 })
      await page.waitForTimeout(500)
      await page
        .getByTestId(section === 'about' ? 'open-account' : 'open-about')
        .click()
      await page
        .getByTestId(
          section === 'about' ? 'settings-account' : 'settings-about'
        )
        .waitFor({ timeout: 15_000 })
    },
    run: ({ page, measure }) =>
      measure(
        () => page.getByTestId(`open-${section}`).click(),
        { appear: `[data-testid="settings-${section}"]` },
        { timeout: 30_000 }
      ),
    async reset({ page }) {
      await page
        .getByTestId(section === 'about' ? 'open-account' : 'open-about')
        .click()
      await page
        .getByTestId(
          section === 'about' ? 'settings-account' : 'settings-about'
        )
        .waitFor({ timeout: 15_000 })
    }
  })),
  {
    group: 'Settings',
    name: 'Open Security: device list rows shown',
    async prepare({ page }) {
      await openSettings(page, 'about')
      await page.getByTestId('open-security').click()
      await page.getByTestId('device').first().waitFor({ timeout: 30_000 })
      await page.getByTestId('open-about').click()
      await page.getByTestId('settings-about').waitFor({ timeout: 15_000 })
    },
    run: ({ page, measure }) =>
      measure(
        () => page.getByTestId('open-security').click(),
        { appear: '[data-testid="device"]' },
        { timeout: 30_000 }
      ),
    async reset({ page }) {
      await page.getByTestId('open-about').click()
      await page.getByTestId('settings-about').waitFor({ timeout: 15_000 })
    }
  },
  {
    group: 'Settings',
    name: 'Open the assistant and development sections',
    skip: 'no assistant harness on this stack (open-assistant is not listed); development shows after 10 clicks on the version, a one-way switch',
    run: () => ({})
  },

  // The heavy controls of Appearance
  {
    group: 'Settings',
    name: 'Switch the theme to dark: repaint',
    async prepare({ page }) {
      await openSettings(page, 'appearance')
      await page.getByTestId('theme-dark').click()
      await page.getByTestId('theme-system').click()
    },
    run: ({ page, measure }) =>
      measure(() => page.getByTestId('theme-dark').click(), {
        appear: 'html[data-theme="dark"]'
      }),
    reset: ({ page }) => page.getByTestId('theme-system').click()
  },
  {
    group: 'Settings',
    name: 'Switch the theme back to light: repaint',
    runs: 4,
    async prepare({ page }) {
      await openSettings(page, 'appearance')
      await page.getByTestId('theme-light').click()
      await page.getByTestId('theme-dark').click()
    },
    run: ({ page, measure }) =>
      measure(() => page.getByTestId('theme-light').click(), {
        appear: 'html[data-theme="light"]'
      }),
    async reset({ page }, i) {
      // The last run leaves the choice the browser started with
      await page.getByTestId(i === 3 ? 'theme-system' : 'theme-dark').click()
    }
  },
  {
    group: 'Settings',
    name: 'Switch the density to compact: page redrawn',
    async prepare({ page }) {
      await openSettings(page, 'appearance')
      await page.getByTestId('density-compact').click()
      await page.getByTestId('density-comfortable').click()
      await page.waitForTimeout(300)
    },
    // The previews of the page take the density: more of them are compact
    run: ({ page, measure }) =>
      measure(() => page.getByTestId('density-compact').click(), {
        more: '[data-density="compact"]'
      }),
    async reset({ page }) {
      await page.getByTestId('density-comfortable').click()
      await page.waitForTimeout(300)
    }
  },
  {
    group: 'Settings',
    name: 'Switch the text size to large: page redrawn',
    async prepare({ page }) {
      await openSettings(page, 'appearance')
      await page.getByTestId('text-size-large').click()
      await page.getByTestId('text-size-normal').click()
      await page.waitForTimeout(300)
    },
    run: ({ page, measure }) =>
      measure(() => page.getByTestId('text-size-large').click(), {
        appear: 'html[data-text-size="large"]'
      }),
    async reset({ page }) {
      await page.getByTestId('text-size-normal').click()
      await page.waitForTimeout(300)
    }
  },
  {
    group: 'Settings',
    name: 'Open the language menu: options shown',
    async prepare({ page }) {
      await openSettings(page, 'appearance')
      await page.getByTestId('language-select').click()
      await page.keyboard.press('Escape')
      await page.waitForTimeout(300)
    },
    run: ({ page, measure }) =>
      measure(() => page.getByTestId('language-select').click(), {
        appear: '[role="option"]'
      }),
    async reset({ page }) {
      await page.keyboard.press('Escape')
      await page.waitForTimeout(300)
    }
  },
  {
    group: 'Settings',
    name: 'Switch the language to French: page translated',
    runs: 4,
    async prepare({ page }) {
      await openSettings(page, 'appearance')
    },
    async run({ page, measure }) {
      await page.getByTestId('language-select').click()
      await page.getByRole('option', { name: 'Français' }).waitFor()
      return measure(
        () => page.getByRole('option', { name: 'Français' }).click(),
        { appear: 'html[lang="fr"]' }
      )
    },
    async reset({ page }) {
      // Back to English, as found
      await page.getByTestId('language-select').click()
      await page.getByRole('option', { name: 'English' }).click()
      await page.waitForSelector('html[lang="en"]')
      await page.waitForTimeout(300)
    }
  },

  // Dialogs of the account section
  {
    group: 'Settings',
    name: 'Open « Edit my profile »: dialog shown',
    async prepare({ page }) {
      await openSettings(page, 'account')
      await page.getByTestId('profile-edit-own').click()
      await page.getByTestId('edit-own-profile').waitFor({ timeout: 15_000 })
      await page.keyboard.press('Escape')
      await page.waitForTimeout(300)
    },
    run: ({ page, measure }) =>
      measure(() => page.getByTestId('profile-edit-own').click(), {
        appear: '[data-testid="edit-own-profile-name"]'
      }),
    async reset({ page }) {
      await page.keyboard.press('Escape')
      await page.waitForTimeout(300)
    }
  },
  {
    group: 'Settings',
    name: 'Open « Set a status »: dialog shown',
    async prepare({ page }) {
      await openSettings(page, 'account')
      await page.getByTestId('profile-set-status').click()
      await page.getByTestId('status-dialog').waitFor({ timeout: 15_000 })
      await page.keyboard.press('Escape')
      await page.waitForTimeout(300)
    },
    run: ({ page, measure }) =>
      measure(() => page.getByTestId('profile-set-status').click(), {
        appear: '[data-testid="status-dialog"]'
      }),
    async reset({ page }) {
      await page.keyboard.press('Escape')
      await page.waitForTimeout(300)
    }
  }
]
