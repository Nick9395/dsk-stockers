import type { MovementKind, TroubleReason } from "../../lib/api"

export const movementKindLabel: Record<MovementKind, string> = {
  inbound: "入庫",
  outbound: "出庫",
  warehouse_return: "倉庫へもどす",
  trouble: "トラブル記録",
  stock_reduction: "在庫を減らす",
}

export const troubleReasonLabel: Record<TroubleReason, string> = {
  shortage: "個数不足",
  defect: "不良品",
  wrong_delivery: "誤納品",
  failure: "故障",
}
