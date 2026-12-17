import { type Theme } from '@mui/material/styles'

const chosen = (theme: Theme): Record<string, object> => ({
  'html[data-wallpaper="none"] &': {
    backgroundColor: theme.vars.palette.background.paper,
    backgroundImage: 'none'
  }
})

export const wallpaper = (theme: Theme): object => ({
  backgroundColor: 'rgb(222 228 252)',
  backgroundImage: 'url(/images/chat-bg-light.jpg)',
  backgroundSize: 'cover',
  backgroundAttachment: 'fixed',
  ...theme.applyStyles('dark', {
    backgroundColor: 'rgb(44 52 72)',
    backgroundImage: 'url(/images/chat-bg-dark.jpg)'
  }),
  ...chosen(theme),
  'html[data-embedded] &': {
    backgroundColor: theme.vars.palette.background.paper,
    backgroundImage: 'none'
  }
})
