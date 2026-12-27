import { createContext, useCallback, useContext, useEffect, useMemo, useRef, type ReactNode } from "react"
import { useFlash } from "../shell/flash"
import { normalizeBarcode } from "./display"
import { emptyScanBuffer, flushIdleScan, pushScanKey, SCAN_IDLE_MS, type ScanBuffer } from "./scanKeys"

type ScanHandler = (code: string) => void

type ScannerApi = {
  register: (handler: ScanHandler | null) => void
}

const ScannerContext = createContext<ScannerApi | null>(null)

function undoScanPrefix(code: string) {
  const active = document.activeElement
  if (!(active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement)) return
  if (active.dataset.barcodeInput === "true") return
  if (!code.startsWith(active.value.slice(-1)) || active.value.endsWith(code)) return
  const next = active.value.slice(0, -1)
  const setter = Object.getOwnPropertyDescriptor(active instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype, "value")?.set
  setter?.call(active, next)
  active.dispatchEvent(new Event("input", { bubbles: true }))
}

export function ScannerProvider({ children }: { children: ReactNode }) {
  const handlerRef = useRef<ScanHandler | null>(null)
  const bufferRef = useRef<ScanBuffer>(emptyScanBuffer())
  const idleRef = useRef(0)
  const { show } = useFlash()

  const register = useCallback((handler: ScanHandler | null) => {
    handlerRef.current = handler
  }, [])

  const api = useMemo(() => ({ register }), [register])

  useEffect(() => {
    function deliver(raw: string) {
      const code = normalizeBarcode(raw)
      if (code === "") return
      if (handlerRef.current) {
        handlerRef.current(code)
        return
      }
      show("この画面ではバーコードを使えません。", "failure")
    }

    function onKeyDown(event: KeyboardEvent) {
      if (event.ctrlKey || event.metaKey || event.altKey) return
      if (event.isComposing) return
      const target = event.target
      if (target instanceof HTMLElement && target.closest("[role='dialog']")) return
      const barcodeField = target instanceof HTMLElement && target.closest("[data-barcode-input='true']")

      const next = pushScanKey(bufferRef.current, event.key, performance.now())
      bufferRef.current = next.buffer
      if (next.swallow && !barcodeField) event.preventDefault()
      window.clearTimeout(idleRef.current)
      if (next.scanned) {
        event.preventDefault()
        if (barcodeField && event.key === "Enter") return
        undoScanPrefix(next.scanned)
        deliver(next.scanned)
        return
      }
      idleRef.current = window.setTimeout(() => {
        const flushed = flushIdleScan(bufferRef.current, performance.now())
        bufferRef.current = flushed.buffer
        if (flushed.scanned) {
          undoScanPrefix(flushed.scanned)
          deliver(flushed.scanned)
        }
      }, SCAN_IDLE_MS)
    }

    document.addEventListener("keydown", onKeyDown, true)
    return () => {
      document.removeEventListener("keydown", onKeyDown, true)
      window.clearTimeout(idleRef.current)
    }
  }, [show])

  return <ScannerContext.Provider value={api}>{children}</ScannerContext.Provider>
}

export function useBarcodeTarget(handler: ScanHandler, enabled = true) {
  const api = useContext(ScannerContext)
  const handlerRef = useRef(handler)
  handlerRef.current = handler

  useEffect(() => {
    if (!api || !enabled) return
    api.register((code) => handlerRef.current(code))
    return () => api.register(null)
  }, [api, enabled])
}
