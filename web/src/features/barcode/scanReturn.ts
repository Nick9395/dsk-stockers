const RETURN_KEY = "dsk-scan-return"
const ITEM_KEY = "dsk-scan-item"

export type ScanReturn = {
  path: "/inbound" | "/outbound"
  recordKind: string
}

export function writeScanReturn(value: ScanReturn) {
  sessionStorage.setItem(RETURN_KEY, JSON.stringify(value))
}

export function readScanReturn(): ScanReturn | null {
  try {
    const raw = sessionStorage.getItem(RETURN_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as ScanReturn
    if (parsed.path !== "/inbound" && parsed.path !== "/outbound") return null
    return parsed
  } catch {
    return null
  }
}

export function clearScanReturn() {
  sessionStorage.removeItem(RETURN_KEY)
}

export function writeScanItem(itemId: number) {
  sessionStorage.setItem(ITEM_KEY, String(itemId))
}

export function takeScanItem() {
  const raw = sessionStorage.getItem(ITEM_KEY)
  sessionStorage.removeItem(ITEM_KEY)
  if (!raw) return null
  const id = Number(raw)
  return Number.isInteger(id) ? id : null
}
