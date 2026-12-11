import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { ApiError } from "../../lib/api"
import "./flash.css"

export const flashDurationMs = 4000

export type FlashTone = "create" | "delete" | "failure"

type Flash = {
  key: number
  message: string
  tone: FlashTone
}

type FlashApi = {
  show: (message: string, tone: FlashTone) => void
  dismiss: () => void
}

const FlashContext = createContext<FlashApi | null>(null)

export function FlashProvider({ children }: { children: ReactNode }) {
  const [flash, setFlash] = useState<Flash | null>(null)
  const sequence = useRef(0)
  const dismiss = useCallback(() => setFlash(null), [])
  const show = useCallback((message: string, tone: FlashTone) => {
    sequence.current += 1
    setFlash({ key: sequence.current, message, tone })
  }, [])

  useEffect(() => {
    if (!flash || flash.tone === "failure") return
    const timer = window.setTimeout(() => setFlash(null), flashDurationMs)
    return () => window.clearTimeout(timer)
  }, [flash])

  useEffect(() => {
    if (!flash) return
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setFlash(null)
    }
    document.addEventListener("keydown", onKeyDown)
    return () => document.removeEventListener("keydown", onKeyDown)
  }, [flash])

  const api = useMemo(() => ({ show, dismiss }), [show, dismiss])
  const live = flash?.tone === "failure" ? "assertive" : "polite"

  return (
    <FlashContext.Provider value={api}>
      {children}
      <div className="flash-live" aria-live={live}>
        {flash ? (
          <button key={flash.key} type="button" className={`flash-bar flash-bar--${flash.tone}`} onClick={dismiss}>
            {flash.message}
          </button>
        ) : null}
      </div>
    </FlashContext.Provider>
  )
}

export function useFlash() {
  const api = useContext(FlashContext)
  if (!api) throw new Error("FlashProvider の中で使ってください")
  return api
}

// 入力の直しは画面に残す。通信失敗と、削除のように操作全体が止まったときは帯にも出す。
export function reportActionError(
  error: unknown,
  fallback: string,
  setErrors: (errors: string[]) => void,
  show: FlashApi["show"],
  flashApiError = false,
) {
  const errors = error instanceof ApiError ? error.errors : [fallback]
  setErrors(errors)
  if ((flashApiError || !(error instanceof ApiError)) && errors[0]) show(errors[0], "failure")
}
