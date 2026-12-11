import { useEffect, useId, useRef, useState } from "react"

export function HintTip({ text }: { text: string }) {
  const tipId = useId()
  const rootRef = useRef<HTMLSpanElement>(null)
  const pinnedRef = useRef(false)
  const [open, setOpen] = useState(false)

  useEffect(() => {
    if (!open) return

    function onKey(event: KeyboardEvent) {
      if (event.key !== "Escape") return
      pinnedRef.current = false
      setOpen(false)
    }

    function onPointerDown(event: PointerEvent) {
      if (rootRef.current?.contains(event.target as Node)) return
      pinnedRef.current = false
      setOpen(false)
    }

    document.addEventListener("keydown", onKey)
    document.addEventListener("pointerdown", onPointerDown)
    return () => {
      document.removeEventListener("keydown", onKey)
      document.removeEventListener("pointerdown", onPointerDown)
    }
  }, [open])

  function toggle() {
    const next = !pinnedRef.current
    pinnedRef.current = next
    setOpen(next)
  }

  function show() {
    setOpen(true)
  }

  function hide() {
    if (!pinnedRef.current) setOpen(false)
  }

  return (
    <span className="hint-tip" ref={rootRef} onMouseEnter={show} onMouseLeave={hide}>
      <button
        type="button"
        className={open ? "hint-tip__button is-open" : "hint-tip__button"}
        aria-label="ヒント"
        aria-expanded={open}
        aria-describedby={open ? tipId : undefined}
        onClick={toggle}
        onFocus={show}
        onBlur={hide}
      >
        <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.5">
          <path className="hint-tip__glass" d="M12 3.5a5.5 5.5 0 0 0-3 10.1V16h6v-2.4A5.5 5.5 0 0 0 12 3.5z" />
          <path d="M10 19h4" />
          <path d="M10.5 21.5h3" />
        </svg>
      </button>
      {open ? (
        <span className="hint-tip__bubble" role="tooltip" id={tipId}>
          <span>{text}</span>
        </span>
      ) : null}
    </span>
  )
}
