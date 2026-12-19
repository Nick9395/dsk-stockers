import type { MovementKind, TroubleReason } from "../../lib/api"

export const movementKindLabel: Record<MovementKind, string> = {
  inbound: "入庫",
  outbound: "出庫",
  warehouse_return: "倉庫へもどす",
  stocktake: "棚卸し",
  trouble: "トラブル記録",
  stock_reduction: "在庫を減らす",
}

export function movementQuantityText(kind: MovementKind | "deletion" | undefined, quantity: string, unit: string) {
  if (kind !== "stocktake") return `${quantity}${unit}`

  const decreased = quantity.startsWith("-")
  const amount = decreased ? quantity.slice(1) : quantity
  return `${amount}${unit}${decreased ? "減" : "増"}`
}

export const troubleReasonLabel: Record<TroubleReason, string> = {
  shortage: "個数不足",
  defect: "不良品",
  wrong_delivery: "誤納品",
  failure: "故障",
}
