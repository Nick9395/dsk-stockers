import { useEffect, useRef } from "react"
import type { HistoryEntry } from "../../lib/api"
import { formatDisplayDate } from "../../lib/tokyoDate"
import { movementKindLabel, movementQuantityText, troubleReasonLabel } from "./labels"

export function historyKey(entry: HistoryEntry) {
  return `${entry.entry_type}-${entry.id}`
}

export function kindText(entry: HistoryEntry) {
  if (entry.entry_type === "deletion" || entry.kind === "deletion") return "削除"
  const name = movementKindLabel[entry.kind]
  if (!entry.trouble_reason) return name
  return `${name}（${troubleReasonLabel[entry.trouble_reason]}）`
}

export function formatCardDate(value: string) {
  return formatDisplayDate(value)
}

export function quantityText(entry: HistoryEntry) {
  const kind = entry.entry_type === "deletion" || entry.kind === "deletion" ? entry.deleted_kind : entry.kind
  return movementQuantityText(kind, entry.quantity, entry.unit)
}

export function moneyText(value: number | null) {
  if (value === null) return ""
  return `${value.toLocaleString("ja-JP")}円`
}

// その種類で記録しない項目は出さない。記録できるのに空の項目はラベルだけ残す。
function detailRows(entry: HistoryEntry) {
  if (entry.entry_type === "deletion" || entry.kind === "deletion") {
    const original = entry.deleted_kind ? movementKindLabel[entry.deleted_kind] : ""
    return [
      { label: "削除日", value: formatCardDate(entry.occurred_on) },
      { label: "元の種類", value: original },
      { label: "品名", value: entry.item_name },
      { label: "数量", value: quantityText(entry) },
      { label: "削除した人", value: entry.deleted_by_name ?? "" },
    ]
  }

  const rows = [
    { label: "日付", value: formatCardDate(entry.occurred_on) },
    { label: "種類", value: kindText(entry) },
    { label: "品名", value: entry.item_name },
    { label: "数量", value: quantityText(entry) },
  ]
  if (entry.kind !== "trouble") {
    rows.push({ label: "残り", value: entry.balance === null ? "" : `${entry.balance}${entry.unit}` })
  }
  rows.push({ label: "保管場所", value: entry.storage_location_name ?? "" })
  if (entry.kind === "outbound" || entry.kind === "warehouse_return" || entry.kind === "trouble") {
    rows.push({ label: "部署", value: entry.department_name ?? "" })
  }
  if (entry.kind === "outbound") rows.push({ label: "用途", value: entry.purpose_name ?? "" })
  if (entry.kind !== "stock_reduction") rows.push({ label: "職員", value: entry.staff_member_name ?? "" })
  if (entry.kind === "inbound" || entry.kind === "trouble") rows.push({ label: "仕入先", value: entry.supplier_name ?? "" })
  if (entry.kind === "trouble" || entry.kind === "stock_reduction") rows.push({ label: "備考", value: entry.note ?? "" })
  if (entry.kind === "inbound" || entry.kind === "outbound" || entry.kind === "warehouse_return" || entry.kind === "stocktake") {
    rows.push(
      { label: "単価", value: moneyText(entry.unit_price) },
      { label: "税区分", value: entry.tax_category ?? "" },
      { label: "税率", value: entry.tax_rate === null ? "" : `${entry.tax_rate}%` },
      { label: "税抜金額", value: moneyText(entry.tax_excluded_amount) },
      { label: "消費税", value: moneyText(entry.tax_amount) },
      { label: "税込金額", value: moneyText(entry.tax_included_amount) },
    )
  }
  if (entry.kind === "trouble" && (entry.trouble_reason === "defect" || entry.trouble_reason === "wrong_delivery")) {
    rows.push({ label: "減らした数量", value: entry.reduced_quantity === null ? "" : `${entry.reduced_quantity}${entry.unit}` })
  }
  rows.push({ label: "記録した人", value: entry.recorded_by_name ?? "" })
  return rows
}

export function HistoryDetail({ entry, onClose }: { entry: HistoryEntry; onClose: () => void }) {
  const closeRef = useRef<HTMLButtonElement>(null)
  const title = entry.entry_type === "deletion" ? "削除の詳細" : "記録の詳細"
  const rows = detailRows(entry)
  const key = historyKey(entry)

  useEffect(() => {
    closeRef.current?.focus()
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") onClose()
    }
    document.addEventListener("keydown", onKey)
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = "hidden"
    return () => {
      document.removeEventListener("keydown", onKey)
      document.body.style.overflow = previousOverflow
      const candidates = [...document.querySelectorAll<HTMLElement>(`[data-history-key="${key}"]`)]
      const visible = candidates.find((element) => element.getClientRects().length > 0) ?? candidates[0]
      visible?.focus()
    }
  }, [key, onClose])

  return (
    <div
      className="history-detail"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div className="history-detail__panel" role="dialog" aria-modal="true" aria-labelledby="history-detail-title">
        <h2 id="history-detail-title" className="history-detail__title">
          {title}
        </h2>
        <dl className="history-detail__list">
          {rows.map((row) => (
            <div key={row.label}>
              <dt>{row.label}</dt>
              <dd>{row.value}</dd>
            </div>
          ))}
        </dl>
        <button ref={closeRef} className="history-detail__close" type="button" onClick={onClose}>
          閉じる
        </button>
      </div>
    </div>
  )
}
