// « Create a task » from a message (ToM-Private#13): what the form of Twake
// Tasks opens with, and what it gives back.
import { computeThreadTitle } from './thread'

/** A new task the form of Twake Tasks opens with. */
export interface TaskDraft {
  title: string
  /** Markdown. */
  description: string
}

/** A task saved in Twake Tasks, as it gives it back. */
export interface CreatedTask {
  id: string
  key: string
  title: string
  url: string
}

// Every ASCII punctuation may be escaped by a backslash (CommonMark)
const PUNCTUATION = /[!-/:-@[-`{-~]/g

// Twake Tasks truncates a longer description: its end, the link, would be lost
const DESCRIPTION_MAX_LENGTH = 50_000

const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' })

/** `quote` in `room` code units at most, cut between two graphemes. */
function fitQuote(quote: string, room: number): string {
  if (quote.length <= room) return quote
  // `containing` reads around the cut alone, not the whole text
  const end = segmenter.segment(quote).containing(room - 1)?.index
  // A « … » on a line of its own would leave the quote
  return `${quote.slice(0, end).replace(/\n$/, '')}…`
}

/** A name written by anyone, as plain text of markdown, on one line. */
const plainLine = (name: string): string =>
  name.replace(/\s+/g, ' ').trim().replace(PUNCTUATION, '\\$&')

/**
 * The draft of a task made from a message: its first line as the title; as
 * the description, the whole message quoted, then its author, its room and
 * its link.
 *
 * How it works: every line of the message, whichever way it ends, starts
 * with « > », so nothing it holds is markdown outside the quote; an empty
 * line closes the quote; the names, written by anyone, are escaped. A quote
 * too long for Twake Tasks is cut, never what follows it.
 *
 * Used by: useCreateTask.
 */
export function taskDraftOf(message: {
  /** The text of the message, or the name of its file. */
  text: string
  author: string
  roomName: string
  /** A link back to the message. */
  link: string
}): TaskDraft {
  const quote = message.text
    .split(/\r\n|\r|\n/)
    .map(line => `> ${line}`)
    .join('\n')
  const from = `${plainLine(message.author)} · ${plainLine(message.roomName)}`
  const ending = `\n\n${from}\n\n<${message.link}>`
  return {
    title: computeThreadTitle(message.text),
    description: `${fitQuote(quote, DESCRIPTION_MAX_LENGTH - ending.length)}${ending}`
  }
}

/**
 * The result of the intent of Twake Tasks, read as untrusted: the task
 * saved, or null for anything else (closed without saving).
 */
export function readCreatedTask(result: unknown): CreatedTask | null {
  if (typeof result !== 'object' || result === null) return null
  const { id, key, title, url } = result as Record<string, unknown>
  return typeof id === 'string' &&
    typeof key === 'string' &&
    typeof title === 'string' &&
    typeof url === 'string'
    ? { id, key, title, url }
    : null
}

/** The page of Twake Tasks, served at `tasksUrl`, that opens a new task. */
export function newTaskUrl(tasksUrl: string): string {
  return `${tasksUrl}/?new=task`
}

/**
 * The link to a saved task, from the address Twake Tasks gives it back with:
 * that address, resolved against Twake Tasks, when it is http(s) on the
 * origin of `tasksUrl`; null otherwise. The address is untrusted: a script,
 * a `blob:` or another site is never linked.
 *
 * Used by: useCreateTask.
 */
export function taskLinkOf(url: string, tasksUrl: string): string | null {
  try {
    const link = new URL(url, tasksUrl)
    // A `blob:` address has the origin of the page that made it
    return /^https?:$/.test(link.protocol) &&
      link.origin === new URL(tasksUrl).origin
      ? link.href
      : null
  } catch {
    return null
  }
}
