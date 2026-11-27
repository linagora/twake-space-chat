// Local design system: what lies behind a conversation, its messages and its
// composer: the gradients of the Figma mockups (« gradient bg », light and
// dark, `public/images/chat-bg-*.jpg`, D192). Inside Twake Space
// (`data-embedded` on the root), none: the room is a part of Space, not of
// Twake Chat (D99), on the paper of the theme as the rest of the page (ADR
// 010 of Twake Space). The user may pick the plain paper (D261): `data-wallpaper`
// on the root, never set inside Twake Space.
import { type Theme } from '@mui/material/styles'

/** The plain paper the user picked, by `data-wallpaper` on the root. */
const chosen = (theme: Theme): Record<string, object> => ({
  'html[data-wallpaper="none"] &': {
    backgroundColor: theme.vars.palette.background.paper,
    backgroundImage: 'none',
    '--conversation-ground': theme.vars.palette.background.paper
  }
})

export const wallpaper = (theme: Theme): object => ({
  // Under the image while it loads
  backgroundColor: 'rgb(222 228 252)',
  backgroundImage: 'url(/images/chat-bg-light.jpg)',
  backgroundSize: 'cover',
  // Fixed to the window, so that the timeline and the composer show one sheet
  backgroundAttachment: 'fixed',
  // One colour close to the image: the ring of a bubble over its quote
  // (`MessageBubble`) takes it, a ring cannot show the gradient
  '--conversation-ground': 'rgb(244 244 250)',
  ...theme.applyStyles('dark', {
    backgroundColor: 'rgb(44 52 72)',
    backgroundImage: 'url(/images/chat-bg-dark.jpg)',
    '--conversation-ground': 'rgb(48 54 73)'
  }),
  ...chosen(theme),
  // Only the root may carry it, set once by the page that starts the app;
  // after the dark scheme and heavier, in both schemes
  'html[data-embedded] &': {
    backgroundColor: theme.vars.palette.background.paper,
    backgroundImage: 'none',
    '--conversation-ground': theme.vars.palette.background.paper
  }
})
