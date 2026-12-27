import { useRef, useState } from "react"
import { BARCODE_MAX } from "./display"
import { CameraScanner, useCameraDeniedHint } from "./CameraScanner"
import "./barcode.css"

export function BarcodeField({
  id,
  label,
  value,
  onChange,
  onScan,
}: {
  id: string
  label: string
  value: string
  onChange: (value: string) => void
  onScan?: (value: string) => void
}) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [cameraOpen, setCameraOpen] = useState(false)
  const deniedHint = useCameraDeniedHint()

  function apply(next: string) {
    onChange(next)
    onScan?.(next)
  }

  return (
    <div className="barcode-field">
      <label htmlFor={id}>{label}</label>
      <div className="barcode-field__row">
        <input
          ref={inputRef}
          id={id}
          value={value}
          maxLength={BARCODE_MAX}
          autoComplete="off"
          spellCheck={false}
          data-barcode-input="true"
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== "Enter") return
            event.preventDefault()
            apply(event.currentTarget.value)
          }}
        />
        <button
          className="barcode-field__camera"
          type="button"
          aria-label="カメラで読み取る"
          onClick={() => {
            inputRef.current?.focus()
            void deniedHint().then((denied) => {
              if (!denied) setCameraOpen(true)
            })
          }}
        >
          <CameraIcon />
        </button>
      </div>
      <CameraScanner
        open={cameraOpen}
        onClose={() => setCameraOpen(false)}
        onRead={(next) => apply(next)}
      />
    </div>
  )
}

function CameraIcon() {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
      <path
        fill="currentColor"
        d="M9 4.5 7.8 6H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-2.8L15 4.5H9Zm3 12.2A3.7 3.7 0 1 1 15.7 13 3.7 3.7 0 0 1 12 16.7Zm0-1.8A1.9 1.9 0 1 0 13.9 13 1.9 1.9 0 0 1 12 14.9Z"
      />
    </svg>
  )
}
