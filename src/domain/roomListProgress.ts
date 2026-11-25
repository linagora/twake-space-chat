/**
 * The room list widens by itself, a step after the other, up to this many
 * rooms; past it, only scrolling (or « Load more ») widens it. A step is a
 * response of about 800 KB for 100 rooms: an account of thousands of rooms
 * does not download them all unasked.
 */
export const ROOM_LIST_AUTO_MAX = 500
