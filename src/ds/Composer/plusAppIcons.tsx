import { useId } from 'react'

import { type SvgIcon } from '../icons'

export const DeviceApp: SvgIcon = props => {
  const id = useId()
  const gradient = `${id}-gradient`
  const filter = `${id}-filter`
  const clip = `${id}-clip`
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 32 32"
      fill="none"
      {...props}
    >
      <g clipPath={`url(#${clip})`}>
        <path
          d="M21.4323 0H10.5677C4.73131 0 0 4.73131 0 10.5677V21.4323C0 27.2687 4.73131 32 10.5677 32H21.4323C27.2687 32 32 27.2687 32 21.4323V10.5677C32 4.73131 27.2687 0 21.4323 0Z"
          fill={`url(#${gradient})`}
        />
        <g filter={`url(#${filter})`}>
          <path
            d="M9.46939 8.4898C8.20702 8.4898 7.18367 9.51314 7.18367 10.7755V20.2449H24.8163V10.7755C24.8163 9.51314 23.793 8.4898 22.5306 8.4898H9.46939ZM16 10.8571C16.2612 10.8571 16.5061 10.9551 16.6857 11.1347L19.6408 14.0898C20.0163 14.4653 20.0163 15.0857 19.6408 15.4612C19.2653 15.8367 18.6449 15.8367 18.2694 15.4612L16.9796 14.1714V18.2857C16.9796 18.8245 16.5388 19.2653 16 19.2653C15.4612 19.2653 15.0204 18.8245 15.0204 18.2857V14.1714L13.7306 15.4612C13.3551 15.8367 12.7347 15.8367 12.3592 15.4612C11.9837 15.0857 11.9837 14.4653 12.3592 14.0898L15.3143 11.1347C15.4939 10.9551 15.7388 10.8571 16 10.8571Z"
            fillRule="evenodd"
            clipRule="evenodd"
            fill="white"
          />
          <path
            d="M5.22449 21.551C5.22449 21.2805 5.44377 21.0612 5.71429 21.0612H26.2857C26.5562 21.0612 26.7755 21.2805 26.7755 21.551V21.8776C26.7755 23.1399 25.7522 24.1633 24.4898 24.1633H7.5102C6.24784 24.1633 5.22449 23.1399 5.22449 21.8776V21.551Z"
            fill="white"
          />
        </g>
      </g>
      <defs>
        <filter
          id={filter}
          x="3.59184"
          y="7.18367"
          width="24.8163"
          height="18.9388"
          filterUnits="userSpaceOnUse"
          colorInterpolationFilters="sRGB"
        >
          <feFlood floodOpacity="0" result="BackgroundImageFix" />
          <feColorMatrix
            in="SourceAlpha"
            type="matrix"
            values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 127 0"
            result="hardAlpha"
          />
          <feOffset dy="0.326531" />
          <feGaussianBlur stdDeviation="0.816326" />
          <feComposite in2="hardAlpha" operator="out" />
          <feColorMatrix
            type="matrix"
            values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0.1 0"
          />
          <feBlend
            mode="normal"
            in2="BackgroundImageFix"
            result="effect1_dropShadow"
          />
          <feBlend
            mode="normal"
            in="SourceGraphic"
            in2="effect1_dropShadow"
            result="shape"
          />
        </filter>
        <linearGradient
          id={gradient}
          x1="5.54775"
          y1="29.1265"
          x2="30.1878"
          y2="1.95755"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0.23" stopColor="#7B5CFA" />
          <stop offset="1" stopColor="#D4A8FF" />
        </linearGradient>
        <clipPath id={clip}>
          <rect width="32" height="32" fill="white" />
        </clipPath>
      </defs>
    </svg>
  )
}

export const PollApp: SvgIcon = props => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 32 32"
    fill="none"
    {...props}
  >
    <path
      d="M22 2H10C5.58172 2 2 5.58172 2 10V22C2 26.4183 5.58172 30 10 30H22C26.4183 30 30 26.4183 30 22V10C30 5.58172 26.4183 2 22 2Z"
      fill="#E8467C"
    />
    <path
      d="M11.2 17H10C9.44772 17 9 17.4477 9 18V22C9 22.5523 9.44772 23 10 23H11.2C11.7523 23 12.2 22.5523 12.2 22V18C12.2 17.4477 11.7523 17 11.2 17Z"
      fill="white"
    />
    <path
      d="M16.6 10H15.4C14.8477 10 14.4 10.4477 14.4 11V22C14.4 22.5523 14.8477 23 15.4 23H16.6C17.1523 23 17.6 22.5523 17.6 22V11C17.6 10.4477 17.1523 10 16.6 10Z"
      fill="white"
    />
    <path
      d="M22 14H20.8C20.2477 14 19.8 14.4477 19.8 15V22C19.8 22.5523 20.2477 23 20.8 23H22C22.5523 23 23 22.5523 23 22V15C23 14.4477 22.5523 14 22 14Z"
      fill="white"
    />
  </svg>
)
