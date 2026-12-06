import type { ReactNode } from "react"

function Icon({ children }: { children: ReactNode }) {
  return (
    <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.5">
      {children}
    </svg>
  )
}

export function InboundIcon() {
  return (
    <Icon>
      <path d="M5 11h14v8H5z" />
      <path d="M12 3v7" />
      <path d="M8.5 7.5L12 11l3.5-3.5" />
    </Icon>
  )
}

export function OutboundIcon() {
  return (
    <Icon>
      <path d="M5 13h14v8H5z" />
      <path d="M12 12V4" />
      <path d="M8.5 7.5L12 4l3.5 3.5" />
    </Icon>
  )
}

export function RegisterIcon() {
  return (
    <Icon>
      <path d="M12 5v14M5 12h14" />
    </Icon>
  )
}

export function UsersIcon() {
  return (
    <Icon>
      <circle cx="9" cy="9" r="3" />
      <circle cx="16" cy="10" r="2.5" />
      <path d="M4 19c.6-2.5 2.5-4 5-4s4.4 1.5 5 4" />
      <path d="M14 15.2c1.4-.4 2.8-.1 4 .8 1 1 1.6 2 1.8 3" />
    </Icon>
  )
}
