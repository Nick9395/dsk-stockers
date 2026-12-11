import { useEffect, useRef } from "react"
import { stepDecimal } from "./stepDecimal"

export function StepNumber({
  label,
  value,
  onChange,
  allowZero = false,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  allowZero?: boolean
}) {
  const inputRef = useRef<HTMLInputElement>(null)
  const valueRef = useRef(value)
  const allowZeroRef = useRef(allowZero)
  const onChangeRef = useRef(onChange)
  valueRef.current = value
  allowZeroRef.current = allowZero
  onChangeRef.current = onChange

  function commit(direction: 1 | -1) {
    const next = stepDecimal(valueRef.current, direction, allowZeroRef.current)
    if (next !== null) onChangeRef.current(next)
  }

  useEffect(() => {
    const input = inputRef.current
    if (!input) return

    const onWheel = (event: WheelEvent) => {
      if (document.activeElement !== input || event.deltaY === 0) return
      event.preventDefault()
      commit(event.deltaY < 0 ? 1 : -1)
    }

    input.addEventListener("wheel", onWheel, { passive: false })
    return () => input.removeEventListener("wheel", onWheel)
  }, [])

  function step(direction: 1 | -1) {
    commit(direction)
    inputRef.current?.focus()
  }

  return (
    <span className="step-number">
      <input
        ref={inputRef}
        aria-label={label}
        inputMode="decimal"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return
          event.preventDefault()
          commit(event.key === "ArrowUp" ? 1 : -1)
        }}
      />
      <span className="step-number__buttons">
        <button
          type="button"
          aria-label="増やす"
          disabled={stepDecimal(value, 1, allowZero) === null}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => step(1)}
        >
          <span className="step-number__chevron step-number__chevron--up" aria-hidden="true" />
        </button>
        <button
          type="button"
          aria-label="減らす"
          disabled={stepDecimal(value, -1, allowZero) === null}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => step(-1)}
        >
          <span className="step-number__chevron step-number__chevron--down" aria-hidden="true" />
        </button>
      </span>
    </span>
  )
}
