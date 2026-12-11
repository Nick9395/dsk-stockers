const MAX_SCALED = 9999999n * 1000n + 999n

// 空欄は増やして 1。小数は桁を保ったまま 1 だけ足す。読めない文字や範囲の外へは動かさない。
export function stepDecimal(value: string, direction: 1 | -1, allowZero: boolean): string | null {
  const text = value.trim()
  if (text === "") return direction === 1 ? "1" : null
  if (!/^\d+(\.\d{1,3})?$/.test(text)) return null

  const [whole, fraction] = text.split(".")
  const nextWhole = BigInt(whole) + BigInt(direction)
  if (nextWhole < 0n) return null

  const next = fraction === undefined ? nextWhole.toString() : `${nextWhole.toString()}.${fraction}`
  const scaled = scale(next)
  const floor = allowZero ? 0n : 1n
  if (scaled < floor || scaled > MAX_SCALED) return null
  return next
}

function scale(text: string): bigint {
  const [whole, fraction = ""] = text.split(".")
  return BigInt(whole) * 1000n + BigInt(fraction.padEnd(3, "0"))
}
