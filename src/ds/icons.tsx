// Local design system: the Material icons of the Flutter Twake Chat that
// twake-icons does not have. To add to twake-icons, then remove.
import { type ReactElement, type SVGAttributes } from 'react'

export type SvgIcon = (props: SVGAttributes<SVGSVGElement>) => ReactElement

export const icon =
  (path: string, viewBox = '0 0 24 24'): SvgIcon =>
  props => (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox={viewBox} {...props}>
      <path d={path} />
    </svg>
  )

/**
 * Framed tighter than the others: the camera is wide and low, and looked
 * smaller than the icons beside it.
 */
const CAMERA_VIEW_BOX = '2 2 20 20'

/** A ghost: the person of a deactivated account. */
export const Ghost = icon(
  'M12 2C7.58 2 4 5.58 4 10v12l2.67-2 2.66 2 2.67-2 2.67 2 2.66-2L20 22V10c0-4.42-3.58-8-8-8zM9 11a1.5 1.5 0 110-3 1.5 1.5 0 010 3zm6 0a1.5 1.5 0 110-3 1.5 1.5 0 010 3z'
)

/** A camera with its lens on the side: a video call. */
export const Videocam = icon(
  'M15 8v8H5V8h10m1-2H4c-.55 0-1 .45-1 1v10c0 .55.45 1 1 1h12c.55 0 1-.45 1-1v-3.5l4 4v-11l-4 4V7c0-.55-.45-1-1-1z',
  CAMERA_VIEW_BOX
)

/** A plus in a circle: attach a file. */
export const AddCircle = icon(
  'M13 7h-2v4H7v2h4v4h2v-4h4v-2h-4V7zm-1-5C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 18c-4.41 0-8-3.59-8-8s3.59-8 8-8 8 3.59 8 8-3.59 8-8 8z'
)

/** A smiling face: pick an emoji. */
export const Smiley = icon(
  'M11.99 2C6.47 2 2 6.48 2 12s4.47 10 9.99 10C17.52 22 22 17.52 22 12S17.52 2 11.99 2zM12 20c-4.42 0-8-3.58-8-8s3.58-8 8-8 8 3.58 8 8-3.58 8-8 8zm3.5-9c.83 0 1.5-.67 1.5-1.5S16.33 8 15.5 8 14 8.67 14 9.5s.67 1.5 1.5 1.5zm-7 0c.83 0 1.5-.67 1.5-1.5S9.33 8 8.5 8 7 8.67 7 9.5 7.67 11 8.5 11zm3.5 6.5c2.33 0 4.31-1.46 5.11-3.5H6.89c.8 2.04 2.78 3.5 5.11 3.5z'
)

/** A clock: the message is on its way to the server (« schedule » of Material,
 *  as the mobile app draws it). */
export const Schedule = icon(
  'M11.99 2C6.47 2 2 6.48 2 12s4.47 10 9.99 10C17.52 22 22 17.52 22 12S17.52 2 11.99 2zM12 20c-4.42 0-8-3.58-8-8s3.58-8 8-8 8 3.58 8 8-3.58 8-8 8zm.5-13H11v6l5.25 3.15.75-1.23-4.5-2.67z'
)

/** One tick: the server has the message. */
export const Done = icon('M9 16.2 4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4L9 16.2z')

/** Two ticks: someone read the message. */
export const DoneAll = icon(
  'M18 7l-1.41-1.41-6.34 6.34 1.41 1.41L18 7zm4.24-1.41L11.66 16.17 7.48 12l-1.41 1.41L11.66 19l12-12-1.42-1.41zM.41 13.41L6 19l1.41-1.41L1.83 12 .41 13.41z'
)

/** Two arrows to the right: forward a message (« Forward2 » of the Figma
 *  library, node 19036:5939). */
export const Forward = icon(
  'M17 7.5V4.5L24 11.5L17 18.5V15.5L21 11.5L17 7.5ZM11 8.5V4.5L18 11.5L11 18.5V14.4C6 14.4 2.5 16 0 19.5C1 14.5 4 9.5 11 8.5Z'
)

/** A crossed-out speaker: a muted conversation. */
export const VolumeOff = icon(
  'M16.5 12c0-1.77-1.02-3.29-2.5-4.03v2.21l2.45 2.45c.03-.2.05-.41.05-.63zm2.5 0c0 .94-.2 1.82-.54 2.64l1.51 1.51C20.63 14.91 21 13.5 21 12c0-4.28-2.99-7.86-7-8.77v2.06c2.89.86 5 3.54 5 6.71zM4.27 3 3 4.27 7.73 9H3v6h4l5 5v-6.73l4.25 4.25c-.67.52-1.42.93-2.25 1.18v2.06c1.38-.31 2.63-.95 3.69-1.81L19.73 21 21 19.73l-9-9L4.27 3zM12 4 9.91 6.09 12 8.18V4z'
)

/** A chevron pointing right: more to the right (the filter chips). */
export const ChevronRight = icon(
  'M10 6 8.59 7.41 13.17 12l-4.58 4.59L10 18l6-6z'
)

/** A chevron pointing left: back to the left. */
export const ChevronLeft = icon('M15.41 7.41 14 6l-6 6 6 6 1.41-1.41L10.83 12z')

/** A chevron pointing down: a group that folds (turned when folded). */
export const ExpandMore = icon('M16.59 8.59 12 13.17 7.41 8.59 6 10l6 6 6-6z')

/** A filled disc: record the call. */
export const RecordCircle = icon(
  'M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2z'
)

/** A box with two « c »: live captions. */
export const ClosedCaption = icon(
  'M19 4H5c-1.11 0-2 .9-2 2v12c0 1.1.89 2 2 2h14c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm-8 7H9.5v-.5h-2v3h2V13H11v1c0 .55-.45 1-1 1H7c-.55 0-1-.45-1-1v-4c0-.55.45-1 1-1h3c.55 0 1 .45 1 1v1zm7 0h-1.5v-.5h-2v3h2V13H18v1c0 .55-.45 1-1 1h-3c-.55 0-1-.45-1-1v-4c0-.55.45-1 1-1h3c.55 0 1 .45 1 1v1z'
)

/** A page of lines: the transcription of the call. */
export const Transcript = icon(
  'M14 2H6c-1.1 0-1.99.9-1.99 2L4 20c0 1.1.89 2 1.99 2H18c1.1 0 2-.9 2-2V8l-6-6zm2 16H8v-2h8v2zm0-4H8v-2h8v2zm-3-5V3.5L18.5 9H13z'
)

/** An open hand: raise the hand. */
export const HandRaised = icon(
  'M23 5.5V20c0 2.2-1.8 4-4 4h-7.3c-1.08 0-2.1-.43-2.85-1.19L1 14.83s1.26-1.23 1.3-1.25c.22-.19.49-.29.79-.29.22 0 .42.06.6.16.04.01 4.31 2.46 4.31 2.46V4c0-.83.67-1.5 1.5-1.5S11 3.17 11 4v7h1V1.5c0-.83.67-1.5 1.5-1.5S15 .67 15 1.5V11h1V2.5c0-.83.67-1.5 1.5-1.5s1.5.67 1.5 1.5V11h1V5.5c0-.83.67-1.5 1.5-1.5s1.5.67 1.5 1.5z'
)

/** A handset: answer a call. */
export const CallHandset = icon(
  'M20.01 15.38c-1.23 0-2.42-.2-3.53-.56a.977.977 0 0 0-1.01.24l-1.57 1.97c-2.83-1.35-5.48-3.9-6.89-6.83l1.95-1.66c.27-.28.35-.67.24-1.02-.37-1.11-.56-2.3-.56-3.53 0-.54-.45-.99-.99-.99H4.19C3.65 3 3 3.24 3 3.99 3 13.28 10.73 21 20.01 21c.71 0 .99-.63.99-1.18v-3.45c0-.54-.45-.99-.99-.99z'
)

/** A handset put down: decline or end a call. */
export const CallEnd = icon(
  'M12 9c-1.6 0-3.15.25-4.6.72v3.1c0 .39-.23.74-.56.9-.98.49-1.87 1.12-2.66 1.85-.18.18-.43.28-.7.28-.28 0-.53-.11-.71-.29L.29 13.08a.956.956 0 0 1-.29-.7c0-.28.11-.53.29-.71C3.34 8.78 7.46 7 12 7s8.66 1.78 11.71 4.67c.18.18.29.43.29.71 0 .28-.11.53-.29.71l-2.48 2.48c-.18.18-.43.29-.71.29-.27 0-.52-.11-.7-.28a11.27 11.27 0 0 0-2.67-1.85.996.996 0 0 1-.56-.9v-3.1C15.15 9.25 13.6 9 12 9z'
)

/** A microphone: the microphone is on. */
export const Mic = icon(
  'M12 14c1.66 0 2.99-1.34 2.99-3L15 5c0-1.66-1.34-3-3-3S9 3.34 9 5v6c0 1.66 1.34 3 3 3zm5.3-3c0 3-2.54 5.1-5.3 5.1S6.7 14 6.7 11H5c0 3.41 2.72 6.23 6 6.72V21h2v-3.28c3.28-.48 6-3.3 6-6.72h-1.7z'
)

/** A crossed-out microphone: the microphone is off. */
export const MicOff = icon(
  'M19 11h-1.7c0 .74-.16 1.43-.43 2.05l1.23 1.23c.56-.98.9-2.09.9-3.28zm-4.02.17c0-.06.02-.11.02-.17V5c0-1.66-1.34-3-3-3S9 3.34 9 5v.18l5.98 5.99zM4.27 3 3 4.27l6.01 6.01V11c0 1.66 1.33 3 2.99 3 .22 0 .44-.03.65-.08l1.66 1.66c-.71.33-1.5.52-2.31.52-2.76 0-5.3-2.1-5.3-5.1H5c0 3.41 2.72 6.23 6 6.72V21h2v-3.28c.91-.13 1.77-.45 2.54-.9L19.73 21 21 19.73 4.27 3z'
)

/** A crossed-out camera: the camera is off. */
export const VideocamOff = icon(
  'M21 6.5l-4 4V7c0-.55-.45-1-1-1H9.82L21 17.18V6.5zM3.27 2 2 3.27 4.73 6H4c-.55 0-1 .45-1 1v10c0 .55.45 1 1 1h12c.21 0 .39-.08.54-.18L19.73 21 21 19.73 3.27 2z',
  CAMERA_VIEW_BOX
)

/** A screen with an arrow: share the screen. */
export const ScreenShare = icon(
  'M20 18c1.1 0 1.99-.9 1.99-2L22 6c0-1.11-.9-2-2-2H4c-1.11 0-2 .89-2 2v10c0 1.1.89 2 2 2H0v2h24v-2h-4zm-7-3.53v-2.19c-2.78 0-4.61.85-6 2.72.56-2.67 2.11-5.33 6-5.87V7l4 3.73-4 3.74z'
)

/** A crossed-out screen: stop sharing it. */
export const StopScreenShare = icon(
  'M21.22 18.02l2 2H24v-2h-2.78zm.77-2l.01-10c0-1.11-.9-2-2-2H7.22l5.23 5.23c.18-.04.36-.07.55-.1V7.02l4 3.73-1.58 1.47 5.54 5.54c.61-.33 1.03-.99 1.03-1.74zM2.39 1.73L1.11 3l1.54 1.54c-.4.36-.65.89-.65 1.48v10c0 1.1.89 2 2 2H0v2h18.13l2.71 2.71 1.27-1.27L2.39 1.73zM7 15.02c.31-1.48.92-2.95 2.07-4.06l1.59 1.59c-1.54.38-2.7 1.18-3.66 2.47z'
)

/** Two arrows together: back to a window. */
export const CloseFullscreen = icon(
  'M22 3.41 16.71 8.7 20 12h-8V4l3.29 3.29L20.59 2 22 3.41zM3.41 22l5.29-5.29L12 20v-8H4l3.29 3.29L2 20.59 3.41 22z'
)

/** Three lines and an arrow to the left: fold the room list. */
export const MenuOpen = icon(
  'M3 18h13v-2H3v2zm0-5h10v-2H3v2zm0-7v2h13V6H3zm18 9.59L17.42 12 21 8.41 19.59 7l-5 5 5 5L21 15.59z'
)

/**
 * A rounded window and its side column: show or hide a side pane. The one
 * of the Feed of Twake Space, drawn with a line.
 */
export const SidePanel: SvgIcon = props => (
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" {...props}>
    <path
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      d="M6.5 3h7A3.5 3.5 0 0 1 17 6.5v7a3.5 3.5 0 0 1-3.5 3.5h-7A3.5 3.5 0 0 1 3 13.5v-7A3.5 3.5 0 0 1 6.5 3ZM8.5 3v14M5.6 7.5h.01M5.6 10h.01"
    />
  </svg>
)

/** Three lines: show the room list again. */
export const Menu = icon('M3 18h18v-2H3v2zm0-5h18v-2H3v2zm0-7v2h18V6H3z')

/** A triangle to the right: play. */
export const PlayArrow = icon('M8 5v14l11-7z')

/** Two bars: pause. */
export const Pause = icon('M6 19h4V5H6v14zm8-14v14h4V5h-4z')

/** Three bars in a box: a poll. */
export const Poll = icon(
  'M19 3H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zM9 17H7v-7h2v7zm4 0h-2V7h2v10zm4 0h-2v-4h2v4z'
)

/** A magnifying glass: a search. */
export const SearchIcon = icon(
  'M15.5 14h-.79l-.28-.27A6.47 6.47 0 0 0 16 9.5 6.5 6.5 0 1 0 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z'
)

/** Three dots one above the other: more actions. */
export const MoreVert = icon(
  'M12 8c1.1 0 2-.9 2-2s-.9-2-2-2-2 .9-2 2 .9 2 2 2zm0 2c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm0 6c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2z'
)

/** A bell struck through: a muted conversation. */
export const NotificationsOff = icon(
  'M20 18.69 7.84 6.14 5.27 3.49 4 4.76l2.8 2.8v.01c-.52.99-.8 2.16-.8 3.42v5l-2 2v1h13.73l2 2L21 19.72l-1-1.03zM12 22c1.11 0 2-.89 2-2h-4c0 1.11.89 2 2 2zm6-7.32V11c0-3.08-1.64-5.64-4.5-6.32V4c0-.83-.67-1.5-1.5-1.5s-1.5.67-1.5 1.5v.68c-.15.03-.29.08-.42.12-.1.03-.2.07-.3.11h-.01c-.01 0-.01 0-.02.01-.23.09-.46.2-.68.31 0 0-.01 0-.01.01L18 14.68z'
)

/** A loudspeaker: a feed, where only some may post. */
export const Campaign = icon(
  'M18 11v2h4v-2h-4zm-2 6.61c.96.71 2.21 1.65 3.2 2.39.4-.53.8-1.07 1.2-1.6-.99-.74-2.24-1.68-3.2-2.4-.4.54-.8 1.08-1.2 1.61zM20.4 5.6c-.4-.53-.8-1.07-1.2-1.6-.99.74-2.24 1.68-3.2 2.4.4.53.8 1.07 1.2 1.6.96-.72 2.21-1.65 3.2-2.4zM4 9c-1.1 0-2 .9-2 2v2c0 1.1.9 2 2 2h1v4h2v-4h1l5 3V6L8 9H4zm11.5 3c0-1.33-.58-2.53-1.5-3.35v6.69c.92-.81 1.5-2.01 1.5-3.34z'
)

/** A speech bubble: a message (generic, unlike the logo of the Chat app). */
export const ChatBubble = icon(
  'M20 2H4c-1.1 0-2 .9-2 2v18l4-4h14c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2zm0 14H5.17L4 17.17V4h16v12z'
)

/** A pencil on a square: the « Create » action of the room list (Library Twake, edit_square). */
export const EditSquare = icon(
  'M5 21C4.45 21 3.97917 20.8042 3.5875 20.4125C3.19583 20.0208 3 19.55 3 19V5C3 4.45 3.19583 3.97917 3.5875 3.5875C3.97917 3.19583 4.45 3 5 3H13.925L11.925 5H5V19H19V12.05L21 10.05V19C21 19.55 20.8042 20.0208 20.4125 20.4125C20.0208 20.8042 19.55 21 19 21H5ZM9 14V11.575C9 11.3083 9.05 11.0542 9.15 10.8125C9.25 10.5708 9.39167 10.3583 9.575 10.175L18.175 1.575C18.375 1.375 18.6 1.225 18.85 1.125C19.1 1.025 19.35 0.975 19.6 0.975C19.8667 0.975 20.1208 1.025 20.3625 1.125C20.6042 1.225 20.825 1.375 21.025 1.575L22.425 3C22.6083 3.2 22.75 3.42083 22.85 3.6625C22.95 3.90417 23 4.15 23 4.4C23 4.65 22.9542 4.89583 22.8625 5.1375C22.7708 5.37917 22.625 5.6 22.425 5.8L13.825 14.4C13.6417 14.5833 13.4292 14.7292 13.1875 14.8375C12.9458 14.9458 12.6917 15 12.425 15H10C9.71667 15 9.47917 14.9042 9.2875 14.7125C9.09583 14.5208 9 14.2833 9 14ZM11 13H12.4L18.2 7.2L17.5 6.5L16.775 5.8L11 11.575V13Z'
)

/** Three linked dots, hollow: share (Material outlined, as the bell and the pen of the left column). */
export const ShareOutlined = icon(
  'M18 16.08c-.76 0-1.44.3-1.96.77L8.91 12.7c.05-.23.09-.46.09-.7s-.04-.47-.09-.7l7.05-4.11c.54.5 1.25.81 2.04.81 1.66 0 3-1.34 3-3s-1.34-3-3-3-3 1.34-3 3c0 .24.04.47.09.7L8.04 9.81C7.5 9.31 6.79 9 6 9c-1.66 0-3 1.34-3 3s1.34 3 3 3c.79 0 1.5-.31 2.04-.81l7.12 4.16c-.05.21-.08.43-.08.65 0 1.61 1.31 2.92 2.92 2.92s2.92-1.31 2.92-2.92-1.31-2.92-2.92-2.92zM18 4c.55 0 1 .45 1 1s-.45 1-1 1-1-.45-1-1 .45-1 1-1zM6 13c-.55 0-1-.45-1-1s.45-1 1-1 1 .45 1 1-.45 1-1 1zm12 7.02c-.55 0-1-.45-1-1s.45-1 1-1 1 .45 1 1-.45 1-1 1z'
)

/** A person and a plus, hollow: add a contact (Material outlined person_add_alt). */
export const PersonAddOutlined = icon(
  'M20 9V6h-2v3h-3v2h3v3h2v-3h3V9h-3zM9 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0-6c1.1 0 2 .9 2 2s-.9 2-2 2-2-.9-2-2 .9-2 2-2zm6.39 8.56C13.71 13.7 11.53 13 9 13s-4.71.7-6.39 1.56C1.61 15.07 1 16.1 1 17.22V20h16v-2.78c0-1.12-.61-2.15-1.61-2.66zM15 18H3v-.78c0-.38.2-.72.52-.88C4.71 15.73 6.63 15 9 15c2.38 0 4.29.73 5.48 1.34.32.16.52.5.52.88V18z'
)

/** The Space of Library Twake (Figma 18833:19628): a cube; the box is cropped to it. */
export const Space: SvgIcon = props => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="3 2 12 12"
    fill="currentColor"
    {...props}
  >
    <path d="M13.6211 5.0072C13.6362 4.99839 13.6487 4.98578 13.6574 4.97063C13.6661 4.95547 13.6707 4.9383 13.6707 4.92083C13.6707 4.90335 13.6661 4.88618 13.6574 4.87103C13.6487 4.85588 13.6362 4.84327 13.6211 4.83446L9.80297 2.61618C9.55867 2.47457 9.2813 2.4 8.99893 2.4C8.71655 2.4 8.43918 2.47457 8.19488 2.61618L4.37751 4.83446C4.36241 4.84327 4.34989 4.85588 4.34119 4.87103C4.33248 4.88618 4.3279 4.90335 4.3279 4.92083C4.3279 4.9383 4.33248 4.95547 4.34119 4.97063C4.34989 4.98578 4.36241 4.99839 4.37751 5.0072L8.94906 7.69643C8.96444 7.70549 8.98196 7.71027 8.9998 7.71027C9.01765 7.71027 9.03517 7.70549 9.05055 7.69643L13.6211 5.0072ZM3.94955 5.68738C3.9343 5.67858 3.917 5.67395 3.89939 5.67398C3.88178 5.67401 3.8645 5.67869 3.84928 5.68754C3.83406 5.69639 3.82144 5.70911 3.81271 5.7244C3.80399 5.73969 3.79945 5.75701 3.79956 5.77462V10.1214C3.79994 10.3309 3.85515 10.5366 3.9597 10.7182C4.06425 10.8997 4.2145 11.0507 4.3955 11.1561L8.44911 13.5866C8.4643 13.5954 8.48153 13.6 8.49908 13.6C8.51662 13.6 8.53385 13.5954 8.54905 13.5866C8.56425 13.5779 8.57687 13.5653 8.58566 13.5501C8.59444 13.5349 8.59907 13.5177 8.59909 13.5001V8.45686C8.59907 8.43932 8.59445 8.4221 8.58567 8.40692C8.57689 8.39174 8.56428 8.37913 8.5491 8.37037L3.94955 5.68738ZM9.39901 8.47436V13.4989C9.39903 13.5164 9.40367 13.5336 9.41245 13.5488C9.42123 13.564 9.43386 13.5766 9.44905 13.5854C9.46425 13.5941 9.48149 13.5988 9.49903 13.5988C9.51657 13.5987 9.53381 13.5941 9.549 13.5854L13.6024 11.1548C13.7832 11.0495 13.9334 10.8988 14.038 10.7175C14.1426 10.5362 14.1979 10.3307 14.1985 10.1214V5.77462C14.1985 5.7571 14.1938 5.7399 14.185 5.72475C14.1762 5.7096 14.1636 5.69703 14.1484 5.68829C14.1332 5.67956 14.116 5.67497 14.0985 5.67498C14.0809 5.675 14.0637 5.67962 14.0486 5.68838L9.44901 8.38811C9.43386 8.39686 9.42127 8.40943 9.4125 8.42456C9.40373 8.43969 9.39908 8.45686 9.39901 8.47436Z" />
  </svg>
)

/** Four corners pointing out: a larger player. */
export const OpenInFull = icon(
  'M21 11V3h-8l3.29 3.29-10 10L3 13v8h8l-3.29-3.29 10-10z'
)

/** Four corners out in a frame: the whole screen. */
export const Fullscreen = icon(
  'M7 14H5v5h5v-2H7v-3zm-2-4h2V7h3V5H5v5zm12 7h-3v2h5v-5h-2v3zM14 5v2h3v3h2V5h-5z'
)

/** A small window in a larger one: the floating player. */
export const PictureInPicture = icon(
  'M19 11h-8v6h8v-6zm4 8V4.98C23 3.88 22.1 3 21 3H3c-1.1 0-2 .88-2 1.98V19c0 1.1.9 2 2 2h18c1.1 0 2-.9 2-2zm-2 .02H3V4.97h18v14.05z'
)

/** Filled form of the twake icon Bell, for the current tab of the bottom bar (D615): the silhouette and the clapper of the outlined Bell, without its inner hole. */
export const BellFilled = icon(
  'M1.4 13.6a.77.77 0 0 1-.57-.23.77.77 0 0 1-.23-.57q0-.34.23-.57A.77.77 0 0 1 1.4 12h.8V6.4q0-1.66 1-2.95a4.6 4.6 0 0 1 2.6-1.69V1.2q0-.5.35-.85T7 0t.85.35.35.85v.56a4.6 4.6 0 0 1 2.6 1.69q1 1.29 1 2.95V12h.8q.34 0 .57.23t.23.57a.77.77 0 0 1-.23.57.77.77 0 0 1-.57.23zM7 16a1.54 1.54 0 0 1-1.13-.47 1.54 1.54 0 0 1-.47-1.13h3.2q0 .66-.47 1.13A1.54 1.54 0 0 1 7 16z',
  '0 0 14 16'
)

/** Filled form of the twake icon Discuss, for the current tab of the bottom bar (D615). */
export const DiscussFilled = icon(
  'M.931 12.565a12 12 0 0 0 .605-1.264C.584 10.143 0 8.698 0 7.108 0 2.988 3.79 0 8 0s8 2.989 8 7.108c0 4.12-3.79 7.109-8 7.109q-.947-.002-1.837-.188c-.908.546-2.057.963-3.373 1.293a1.76 1.76 0 0 1-1.968-2.56z',
  '0 0 16 16'
)

/** Filled form of the twake icon Peoples, for the current tab of the bottom bar (D615). */
export const PeoplesFilled = icon(
  'M16 11c1.66 0 2.99-1.34 2.99-3S17.66 5 16 5s-3 1.34-3 3 1.34 3 3 3m-8 0c1.66 0 2.99-1.34 2.99-3S9.66 5 8 5 5 6.34 5 8s1.34 3 3 3m0 2c-2.33 0-7 1.17-7 3.5V19h14v-2.5c0-2.33-4.67-3.5-7-3.5m8 0c-.29 0-.62.02-.97.05 1.16.84 1.97 1.97 1.97 3.45V19h6v-2.5c0-2.33-4.67-3.5-7-3.5'
)

/** Filled form of the twake icon Setting, for the current tab of the bottom bar (D615). */
export const SettingFilled = icon(
  'M19.14 12.94c.04-.3.06-.61.06-.94 0-.32-.02-.64-.07-.94l2.03-1.58c.18-.14.23-.41.12-.61l-1.92-3.32c-.12-.22-.37-.29-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54c-.04-.24-.24-.41-.48-.41h-3.84c-.24 0-.43.17-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96c-.22-.08-.47 0-.59.22L2.74 8.87c-.12.21-.08.47.12.61l2.03 1.58c-.05.3-.09.63-.09.94s.02.64.07.94l-2.03 1.58c-.18.14-.23.41-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32c.12-.22.07-.47-.12-.61zM12 15.6c-1.98 0-3.6-1.62-3.6-3.6s1.62-3.6 3.6-3.6 3.6 1.62 3.6 3.6-1.62 3.6-3.6 3.6',
  '2 2 20 20'
)

/** A filled moon crescent: Do not disturb is on (« DarkMode » of Material). */
export const DarkMode = icon(
  'M12 3c-4.97 0-9 4.03-9 9s4.03 9 9 9 9-4.03 9-9c0-.46-.04-.92-.1-1.36-.98 1.37-2.58 2.26-4.4 2.26-2.98 0-5.4-2.42-5.4-5.4 0-1.81.89-3.42 2.26-4.4-.44-.06-.9-.1-1.36-.1z'
)

/** The outline of a moon crescent: Do not disturb is off (« DarkModeOutlined »
 *  of Material). */
export const DarkModeOutlined = icon(
  'M9.37 5.51c-.18.64-.27 1.31-.27 1.99 0 4.08 3.32 7.4 7.4 7.4.68 0 1.35-.09 1.99-.27C17.45 17.19 14.93 19 12 19c-3.86 0-7-3.14-7-7 0-2.93 1.81-5.45 4.37-6.49zM12 3c-4.97 0-9 4.03-9 9s4.03 9 9 9 9-4.03 9-9c0-.46-.04-.92-.1-1.36-.98 1.37-2.58 2.26-4.4 2.26-2.98 0-5.4-2.42-5.4-5.4 0-1.81.89-3.42 2.26-4.4-.44-.06-.9-.1-1.36-.1z'
)

/** Three people, solid: a channel (the kind badge of the room list). */
export const GroupsFilled = icon(
  'M12 12.75c1.63 0 3.07.39 4.24.9 1.08.48 1.76 1.56 1.76 2.73V18H6v-1.61c0-1.18.68-2.26 1.76-2.73 1.17-.52 2.61-.91 4.24-.91zM4 13c1.1 0 2-.9 2-2s-.9-2-2-2-2 .9-2 2 .9 2 2 2zm1.13 1.1c-.37-.06-.74-.1-1.13-.1-.99 0-1.93.21-2.78.58C.48 14.9 0 15.62 0 16.43V18h4.5v-1.61c0-.83.23-1.61.63-2.29zM20 13c1.1 0 2-.9 2-2s-.9-2-2-2-2 .9-2 2 .9 2 2 2zm4 3.43c0-.81-.48-1.53-1.22-1.85-.85-.37-1.79-.58-2.78-.58-.39 0-.76.04-1.13.1.4.68.63 1.46.63 2.29V18H24v-1.57zM12 6c1.66 0 3 1.34 3 3s-1.34 3-3 3-3-1.34-3-3 1.34-3 3-3z'
)

/** A solid globe: a public room (the kind badge of the room list). */
export const PublicFilled = icon(
  'M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-1 17.93c-3.95-.49-7-3.85-7-7.93 0-.62.08-1.21.21-1.79L9 15v1c0 1.1.9 2 2 2v1.93zm6.9-2.54c-.26-.81-1-1.39-1.9-1.39h-1v-3c0-.55-.45-1-1-1H8v-2h2c.55 0 1-.45 1-1V7h2c1.1 0 2-.9 2-2v-.41c2.93 1.19 5 4.06 5 7.41 0 2.08-.8 3.97-2.1 5.39z'
)

/** Three solid dots: a space (the kind badge of the room list). */
export const WorkspacesFilled = icon(
  'M6 13c-2.2 0-4 1.8-4 4s1.8 4 4 4 4-1.8 4-4-1.8-4-4-4zm6-10C9.8 3 8 4.8 8 7s1.8 4 4 4 4-1.8 4-4-1.8-4-4-4zm6 10c-2.2 0-4 1.8-4 4s1.8 4 4 4 4-1.8 4-4-1.8-4-4-4z'
)
