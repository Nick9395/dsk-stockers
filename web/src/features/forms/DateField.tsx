import { useEffect, useId, useLayoutEffect, useRef, useState } from "react"
import { eraName, formatDisplayDate, todayInTokyo } from "../../lib/tokyoDate"
import "../shell/shell.css"

const WEEKDAYS = ["日", "月", "火", "水", "木", "金", "土"]
const WEEKS = 6
const DAYS = WEEKS * WEEKDAYS.length

type DateFieldProps = {
  value: string
  onChange: (value: string) => void
  max?: string
  allowEmpty?: boolean
  className?: string
}

function isoDate(year: number, monthIndex: number, day: number) {
  return `${year}-${String(monthIndex + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`
}

function monthOf(iso: string) {
  const [year, month] = iso.split("-").map(Number)
  return { year, monthIndex: month - 1 }
}

function shiftMonth(year: number, monthIndex: number, amount: number) {
  const next = new Date(year, monthIndex + amount, 1)
  return { year: next.getFullYear(), monthIndex: next.getMonth() }
}

function monthCells(year: number, monthIndex: number) {
  const start = new Date(year, monthIndex, 1 - new Date(year, monthIndex, 1).getDay())
  return Array.from({ length: DAYS }, (_, index) => {
    const date = new Date(start)
    date.setDate(start.getDate() + index)
    return {
      iso: isoDate(date.getFullYear(), date.getMonth(), date.getDate()),
      day: date.getDate(),
      weekday: date.getDay(),
      outside: date.getMonth() !== monthIndex,
    }
  })
}

export function DateField({ value, onChange, max, allowEmpty = false, className }: DateFieldProps) {
  const labelId = useId()
  const rootRef = useRef<HTMLDivElement>(null)
  const calendarRef = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  const [view, setView] = useState(() => monthOf(value || todayInTokyo()))
  const today = todayInTokyo()
  const shown = value ? formatDisplayDate(value) : "日付を選択"
  const era = eraName(view.year, view.monthIndex)
  const title = `${view.year}年${era ? `(${era})` : ""}${view.monthIndex + 1}月`

  function openCalendar() {
    const anchor = rootRef.current?.querySelector("button")
    if (anchor) {
      const rect = anchor.getBoundingClientRect()
      const limitBottom = visibleBottom()
      const height = 360
      if (rect.bottom + 4 + height > limitBottom && rect.top < height) {
        const targetTop = Math.max(56, limitBottom - height - rect.height - 4)
        window.scrollBy(0, rect.top - targetTop)
      }
    }
    setView(monthOf(value || today))
    setOpen(true)
  }

  function closeCalendar() {
    setOpen(false)
  }

  function choose(next: string) {
    onChange(next)
    setOpen(false)
  }

  useLayoutEffect(() => {
    const calendar = calendarRef.current
    const anchor = rootRef.current?.querySelector("button")
    if (!open || !calendar || !anchor) return
    const margin = 8
    const rect = anchor.getBoundingClientRect()
    const height = calendar.offsetHeight
    const width = calendar.offsetWidth
    const limitBottom = visibleBottom()
    let top = rect.bottom + 4
    if (top + height > limitBottom) {
      const aboveTop = rect.top - height - 4
      top = aboveTop >= margin ? aboveTop : Math.max(margin, limitBottom - height)
    }
    let left = rect.left
    if (left + width > window.innerWidth - margin) left = Math.max(margin, window.innerWidth - width - margin)
    calendar.style.top = `${top}px`
    calendar.style.left = `${left}px`
  }, [open, view])

  useEffect(() => {
    if (!open) return
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false)
    }
    function onPointerDown(event: PointerEvent) {
      if (rootRef.current?.contains(event.target as Node)) return
      setOpen(false)
    }
    document.addEventListener("keydown", onKey)
    document.addEventListener("pointerdown", onPointerDown)
    return () => {
      document.removeEventListener("keydown", onKey)
      document.removeEventListener("pointerdown", onPointerDown)
    }
  }, [open])

  return (
    <div className={className ? `date-field ${className}` : "date-field"} ref={rootRef}>
      <button className="date-field__button" type="button" aria-label={shown} aria-expanded={open} aria-haspopup="dialog" onClick={() => (open ? closeCalendar() : openCalendar())}>
        <span className="date-field__value">{shown}</span>
        <CalendarMark />
      </button>
      {open ? (
        <div className="date-calendar" ref={calendarRef} role="dialog" aria-modal="false" aria-labelledby={labelId}>
          <div className="date-calendar__nav">
            <button type="button" aria-label="前年" onClick={() => setView((current) => shiftMonth(current.year, current.monthIndex, -12))}>
              «
            </button>
            <button type="button" aria-label="前月" onClick={() => setView((current) => shiftMonth(current.year, current.monthIndex, -1))}>
              ‹
            </button>
            <p id={labelId} className="date-calendar__title">
              {title}
            </p>
            <button type="button" aria-label="翌月" onClick={() => setView((current) => shiftMonth(current.year, current.monthIndex, 1))}>
              ›
            </button>
            <button type="button" aria-label="翌年" onClick={() => setView((current) => shiftMonth(current.year, current.monthIndex, 12))}>
              »
            </button>
          </div>
          <div className="date-calendar__weekdays" aria-hidden="true">
            {WEEKDAYS.map((weekday, index) => (
              <span key={weekday} className={weekdayClass(index)}>
                {weekday}
              </span>
            ))}
          </div>
          <div className="date-calendar__grid">
            {monthCells(view.year, view.monthIndex).map((cell) => {
              const disabled = max !== undefined && cell.iso > max
              const selected = cell.iso === value
              return (
                <button
                  key={cell.iso}
                  type="button"
                  className={dayClass(cell.weekday, cell.outside, selected, cell.iso === today)}
                  data-date={cell.iso}
                  disabled={disabled}
                  aria-pressed={selected}
                  aria-label={formatDisplayDate(cell.iso)}
                  onClick={() => choose(cell.iso)}
                >
                  {cell.day}
                </button>
              )
            })}
          </div>
          <div className="date-calendar__actions">
            <button type="button" disabled={max !== undefined && today > max} onClick={() => choose(today)}>
              今日
            </button>
            {allowEmpty ? (
              <button type="button" onClick={() => choose("")}>
                指定しない
              </button>
            ) : null}
            <button type="button" onClick={closeCalendar}>
              閉じる
            </button>
          </div>
        </div>
      ) : null}
    </div>
  )
}

function CalendarMark() {
  return (
    <svg className="date-field__icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M20 3h-1V1h-2v2H7V1H5v2H4c-1.1 0-2 .9-2 2v16c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm0 18H4V8h16v13z" />
    </svg>
  )
}

function visibleBottom() {
  const nav = document.querySelector(".work-nav--bottom")
  if (!nav || getComputedStyle(nav).display === "none") return window.innerHeight - 8
  return window.innerHeight - nav.getBoundingClientRect().height - 8
}

function weekdayClass(index: number) {
  if (index === 0) return "date-calendar__weekday is-sunday"
  if (index === 6) return "date-calendar__weekday is-saturday"
  return "date-calendar__weekday"
}

function dayClass(weekday: number, outside: boolean, selected: boolean, today: boolean) {
  const names = ["date-calendar__day"]
  if (weekday === 0) names.push("is-sunday")
  if (weekday === 6) names.push("is-saturday")
  if (outside) names.push("is-outside")
  if (today) names.push("is-today")
  if (selected) names.push("is-selected")
  return names.join(" ")
}
