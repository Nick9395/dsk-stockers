export const BARCODE_MAX = 255
export const BARCODE_DISPLAY_MAX = 32

// 保存値は切らず、一覧や詳細の見た目だけを短くする。
export function displayBarcode(value: string | null | undefined) {
  if (!value) return ""
  if (value.length <= BARCODE_DISPLAY_MAX) return value
  return `${value.slice(0, BARCODE_DISPLAY_MAX)}...`
}

export function normalizeBarcode(value: string) {
  return value.replace(/^\s+|\s+$/g, "")
}
