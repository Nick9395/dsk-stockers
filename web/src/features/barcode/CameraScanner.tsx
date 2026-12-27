import { useEffect, useRef } from "react"
import { useMessageBox } from "../shell/messageBox"
import "./barcode.css"

export function CameraScanner({
  open,
  onClose,
  onRead,
}: {
  open: boolean
  onClose: () => void
  onRead: (value: string) => void
}) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const { alert } = useMessageBox()
  const onCloseRef = useRef(onClose)
  const onReadRef = useRef(onRead)

  useEffect(() => {
    onCloseRef.current = onClose
    onReadRef.current = onRead
  }, [onClose, onRead])

  useEffect(() => {
    if (!open) return
    let cancelled = false
    let timer = 0

    async function start() {
      const { cameraUnavailableReason, readBarcodeFromVideo } = await import("./decode")
      const unavailable = cameraUnavailableReason()
      if (unavailable) {
        await alert(unavailable)
        onCloseRef.current()
        return
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" } },
          audio: false,
        })
        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop())
          return
        }
        streamRef.current = stream
        const video = videoRef.current
        if (!video) return
        video.srcObject = stream
        await video.play()
        const tick = async () => {
          if (cancelled || !videoRef.current) return
          try {
            const value = await readBarcodeFromVideo(videoRef.current)
            if (value) {
              onReadRef.current(value)
              onCloseRef.current()
              return
            }
          } catch {
            // 1フレームの失敗では止めず、次のフレームで続ける。
          }
          timer = window.setTimeout(() => void tick(), 200)
        }
        void tick()
      } catch (caught) {
        const name = caught instanceof DOMException ? caught.name : ""
        if (name === "NotAllowedError" || name === "PermissionDeniedError") {
          await alert("カメラが許可されていません。設定でこのアプリのカメラを許可し、ページを再読み込みしてください。")
        } else if (name === "NotFoundError" || name === "OverconstrainedError") {
          await alert("カメラが見つかりません。手入力かスキャナーを使ってください。")
        } else {
          await alert("カメラを起動できませんでした。手入力かスキャナーを使ってください。")
        }
        onCloseRef.current()
      }
    }

    void start()
    return () => {
      cancelled = true
      window.clearTimeout(timer)
      streamRef.current?.getTracks().forEach((track) => track.stop())
      streamRef.current = null
    }
  }, [alert, open])

  if (!open) return null

  return (
    <div
      className="camera-scan"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div className="camera-scan__panel" role="dialog" aria-modal="true" aria-labelledby="camera-scan-title">
        <h2 id="camera-scan-title" className="camera-scan__title">
          バーコードを読み取る
        </h2>
        <video ref={videoRef} className="camera-scan__video" muted playsInline />
        <button className="camera-scan__close" type="button" onClick={onClose}>
          閉じる
        </button>
      </div>
    </div>
  )
}

export function useCameraDeniedHint() {
  const { alert } = useMessageBox()
  return async () => {
    const permission = await navigator.permissions?.query({ name: "camera" as PermissionName }).catch(() => null)
    if (permission?.state === "denied") {
      await alert("カメラが許可されていません。設定でこのアプリのカメラを許可し、ページを再読み込みしてください。")
      return true
    }
    return false
  }
}
