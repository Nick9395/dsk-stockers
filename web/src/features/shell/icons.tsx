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

export function StockIcon() {
  return (
    <Icon>
      <path d="M4 8h16v12H4z" />
      <path d="M4 14h16" />
      <path d="M12 8v12" />
    </Icon>
  )
}

export function HistoryIcon() {
  return (
    <Icon>
      <path d="M8 7h11M8 12h11M8 17h11" />
      <path d="M5 7h.01M5 12h.01M5 17h.01" strokeWidth="2.5" strokeLinecap="round" />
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
