const DETECTOR_FORMATS = ["ean_13", "ean_8", "upc_a", "upc_e", "code_128", "code_39", "qr_code", "data_matrix"]
const ZXING_FORMATS = ["EAN-13", "EAN-8", "UPC-A", "UPC-E", "Code128", "Code39", "QRCode", "DataMatrix"] as const

type Detector = {
  detect: (source: ImageBitmapSource) => Promise<Array<{ rawValue: string }>>
}

type DetectorConstructor = {
  new (options?: { formats?: string[] }): Detector
  getSupportedFormats?: () => Promise<string[]>
}

function detectorConstructor() {
  return (window as Window & { BarcodeDetector?: DetectorConstructor }).BarcodeDetector
}

async function nativeDetector() {
  const DetectorClass = detectorConstructor()
  if (!DetectorClass) return null
  try {
    const supported = DetectorClass.getSupportedFormats ? await DetectorClass.getSupportedFormats() : DETECTOR_FORMATS
    const formats = DETECTOR_FORMATS.filter((format) => supported.includes(format))
    if (formats.length === 0) return null
    return new DetectorClass({ formats })
  } catch {
    return null
  }
}

async function readWithZxing(source: ImageData) {
  const reader = await import("zxing-wasm/reader")
  await reader.prepareZXingModule({
    overrides: {
      locateFile: (path: string, prefix: string) => (path.endsWith(".wasm") ? "/zxing_reader.wasm" : `${prefix}${path}`),
    },
    fireImmediately: true,
  })
  const results = await reader.readBarcodes(source, {
    formats: [...ZXING_FORMATS],
    tryHarder: true,
    maxNumberOfSymbols: 1,
  })
  return results[0]?.text ?? null
}

export async function readBarcodeFromVideo(video: HTMLVideoElement) {
  const detector = await nativeDetector()
  if (detector) {
    const found = await detector.detect(video)
    return found[0]?.rawValue ?? null
  }

  if (video.videoWidth === 0 || video.videoHeight === 0) return null
  const canvas = document.createElement("canvas")
  canvas.width = video.videoWidth
  canvas.height = video.videoHeight
  const context = canvas.getContext("2d")
  if (!context) return null
  context.drawImage(video, 0, 0)
  return readWithZxing(context.getImageData(0, 0, canvas.width, canvas.height))
}

export function cameraUnavailableReason() {
  if (!window.isSecureContext) return "カメラは安全な接続でのみ使えます。手入力かスキャナーを使ってください。"
  if (!navigator.mediaDevices?.getUserMedia) return "この端末ではカメラを使えません。手入力かスキャナーを使ってください。"
  return null
}
