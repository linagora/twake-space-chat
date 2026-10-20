// Local design system: what lies behind a conversation, its messages and its
// composer: the gradients of the Figma mockups (« gradient bg », light and
// dark, `public/images/chat-bg-*.jpg`, D192). Inside Twake Space
// (`data-embedded` on the root), none: the room is a part of Space, not of
// Twake Chat (D99), on the paper of the theme as the rest of the page (ADR
// 010 of Twake Space). The user may pick another one (Dxxx): `data-wallpaper`
// on the root, never set inside Twake Space.
import { type Theme } from '@mui/material/styles'

/** The other gradients of the settings, light then dark (Dxxx). */
const GRADIENTS: Record<string, readonly [string, string, string, string]> = {
  ocean: ['#dff3fb', '#c4d8f6', '#1b2c3c', '#22344f'],
  sunset: ['#fde8dc', '#f3d0e2', '#3a2630', '#2c2238'],
  forest: ['#e3f4e1', '#c9e5d8', '#1f3029', '#22332f']
}

const gradient = (from: string, to: string): object => ({
  backgroundColor: from,
  backgroundImage: `linear-gradient(160deg, ${from}, ${to})`
})

/** The wallpaper the user picked, by `data-wallpaper` on the root. */
function chosen(theme: Theme): Record<string, object> {
  const styles: Record<string, object> = {
    'html[data-wallpaper="none"] &': {
      backgroundColor: theme.vars.palette.background.paper,
      backgroundImage: 'none'
    }
  }
  for (const [name, [from, to, darkFrom, darkTo]] of Object.entries(
    GRADIENTS
  )) {
    styles[`html[data-wallpaper="${name}"] &`] = gradient(from, to)
    styles[`html[data-wallpaper="${name}"][data-theme="dark"] &`] = gradient(
      darkFrom,
      darkTo
    )
  }
  return styles
}

export const wallpaper = (theme: Theme): object => ({
  // Under the image while it loads
  backgroundColor: 'rgb(222 228 252)',
  backgroundImage: 'url(/images/chat-bg-light.jpg)',
  backgroundSize: 'cover',
  // Fixed to the window, so that the timeline and the composer show one sheet
  backgroundAttachment: 'fixed',
  ...theme.applyStyles('dark', {
    backgroundColor: 'rgb(44 52 72)',
    backgroundImage: 'url(/images/chat-bg-dark.jpg)'
  }),
  ...chosen(theme),
  // Only the root may carry it, set once by the page that starts the app;
  // after the dark scheme and heavier, in both schemes
  'html[data-embedded] &': {
    backgroundColor: theme.vars.palette.background.paper,
    backgroundImage: 'none'
  }
})
