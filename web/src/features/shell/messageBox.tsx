import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import "./messageBox.css"

type MessageAction = {
  label: string
  value: string
}

type MessageRequest = {
  message: string
  actions: MessageAction[]
  resolve: (value: string) => void
}

type MessageBoxApi = {
  alert: (message: string) => Promise<void>
  confirm: (message: string) => Promise<boolean>
}

const MessageBoxContext = createContext<MessageBoxApi | null>(null)

export function MessageBoxProvider({ children }: { children: ReactNode }) {
  const [request, setRequest] = useState<MessageRequest | null>(null)
  const requestRef = useRef<MessageRequest | null>(null)
  requestRef.current = request

  const close = useCallback((value: string) => {
    const current = requestRef.current
    if (!current) return
    requestRef.current = null
    setRequest(null)
    current.resolve(value)
  }, [])

  const open = useCallback((message: string, actions: MessageAction[]) => {
    return new Promise<string>((resolve) => {
      const next = { message, actions, resolve }
      requestRef.current = next
      setRequest(next)
    })
  }, [])

  const api = useMemo<MessageBoxApi>(
    () => ({
      alert: async (message) => {
        await open(message, [{ label: "閉じる", value: "ok" }])
      },
      confirm: async (message) => (await open(message, [{ label: "はい", value: "yes" }, { label: "いいえ", value: "no" }])) === "yes",
    }),
    [open],
  )

  useEffect(() => {
    if (!request) return
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape" || !request) return
      close(request.actions.length === 1 ? request.actions[0].value : "no")
    }
    document.addEventListener("keydown", onKeyDown)
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = "hidden"
    return () => {
      document.removeEventListener("keydown", onKeyDown)
      document.body.style.overflow = previousOverflow
    }
  }, [close, request])

  return (
    <MessageBoxContext.Provider value={api}>
      {children}
      {request ? (
        <div
          className="message-box"
          onMouseDown={(event) => {
            if (event.target !== event.currentTarget) return
            close(request.actions.length === 1 ? request.actions[0].value : "no")
          }}
        >
          <div className="message-box__panel" role="dialog" aria-modal="true" aria-labelledby="message-box-text">
            <p id="message-box-text" className="message-box__text">
              {request.message}
            </p>
            <div className="message-box__actions">
              {request.actions.map((action) => (
                <button key={action.value} className="message-box__button" type="button" onClick={() => close(action.value)}>
                  {action.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      ) : null}
    </MessageBoxContext.Provider>
  )
}

export function useMessageBox() {
  const api = useContext(MessageBoxContext)
  if (!api) throw new Error("MessageBoxProvider の中で使ってください")
  return api
}
