// The arrival dialog of notifications is modal: it would hide the screen
// under test in every spec that renders RoomsScreen. It shows nowhere unless
// a spec asks for the real one with `jest.unmock('./NotificationPrompt')`.
jest.mock('@/ui/NotificationPrompt', () => ({ NotificationPrompt: () => null }))
