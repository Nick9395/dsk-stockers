export const SCAN_KEY_GAP_MS = 50
export const SCAN_IDLE_MS = 90
export const SCAN_MIN_LENGTH = 4

export type ScanBuffer = {
  chars: string
  lastAt: number
  startedAt: number
}

export function emptyScanBuffer(): ScanBuffer {
  return { chars: "", lastAt: 0, startedAt: 0 }
}

function isRapid(buffer: ScanBuffer, now: number) {
  return buffer.chars.length > 0 && now - buffer.lastAt <= SCAN_KEY_GAP_MS
}

// 速い連続入力をスキャナーとみなす。遅い手入力は通常のキー操作のままにする。
export function pushScanKey(buffer: ScanBuffer, key: string, now: number): { buffer: ScanBuffer; scanned: string | null; swallow: boolean } {
  if (key === "Enter") {
    const scanned = buffer.chars.length >= 1 && now - buffer.lastAt <= SCAN_KEY_GAP_MS ? buffer.chars : null
    return { buffer: emptyScanBuffer(), scanned, swallow: scanned !== null }
  }

  if (key.length !== 1) {
    return { buffer, scanned: null, swallow: false }
  }

  if (!isRapid(buffer, now) && buffer.chars.length > 0 && now - buffer.lastAt > SCAN_KEY_GAP_MS) {
    const next = { chars: key, lastAt: now, startedAt: now }
    return { buffer: next, scanned: null, swallow: false }
  }

  if (buffer.chars.length === 0 || now - buffer.lastAt > SCAN_KEY_GAP_MS) {
    return { buffer: { chars: key, lastAt: now, startedAt: now }, scanned: null, swallow: false }
  }

  const next = { chars: buffer.chars + key, lastAt: now, startedAt: buffer.startedAt }
  return { buffer: next, scanned: null, swallow: true }
}

export function flushIdleScan(buffer: ScanBuffer, now: number): { buffer: ScanBuffer; scanned: string | null } {
  if (buffer.chars.length < SCAN_MIN_LENGTH) return { buffer, scanned: null }
  if (now - buffer.lastAt < SCAN_IDLE_MS) return { buffer, scanned: null }
  if (buffer.lastAt - buffer.startedAt > SCAN_KEY_GAP_MS * Math.max(buffer.chars.length - 1, 1) + SCAN_IDLE_MS) {
    return { buffer: emptyScanBuffer(), scanned: null }
  }
  return { buffer: emptyScanBuffer(), scanned: buffer.chars }
}
