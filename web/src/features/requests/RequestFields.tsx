import type { Item, ItemRequest } from "../../lib/api"
import { BarcodeField } from "../barcode/BarcodeField"
import { requestKindLabel, type RequestKind } from "./labels"

export type RequestFormValues = {
  kind: RequestKind | ""
  body: string
  barcode: string
  itemId: string
  targetRequestId: string
}

export function emptyRequestForm(): RequestFormValues {
  return { kind: "", body: "", barcode: "", itemId: "", targetRequestId: "" }
}

export function RequestFields({
  values,
  items,
  pendingRequests,
  onChange,
}: {
  values: RequestFormValues
  items: Item[]
  pendingRequests: ItemRequest[]
  onChange: (patch: Partial<RequestFormValues>) => void
}) {
  const barcodeItems = items.filter((item) => !item.barcode)
  const bodyLabel = values.kind === "withdrawal" ? "取り下げ理由（任意）" : "内容（任意）"

  return (
    <>
      <label>
        要件
        <select
          value={values.kind}
          onChange={(event) =>
            onChange({
              kind: event.target.value as RequestKind | "",
              itemId: "",
              targetRequestId: "",
            })
          }
        >
          <option value="">選択してください</option>
          {Object.entries(requestKindLabel).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </label>
      {values.kind === "registered_barcode" ? (
        <label>
          物品
          <select value={values.itemId} onChange={(event) => onChange({ itemId: event.target.value })}>
            <option value="">選択してください</option>
            {barcodeItems.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      {values.kind === "withdrawal" ? (
        <label>
          取り下げる依頼
          <select value={values.targetRequestId} onChange={(event) => onChange({ targetRequestId: event.target.value })}>
            <option value="">選択してください</option>
            {pendingRequests
              .filter((request) => request.status === "open")
              .map((request) => (
                <option key={request.id} value={request.id}>
                  {request.kind === "other" ? "その他" : request.kind_label}（{request.requested_on}）
                </option>
              ))}
          </select>
        </label>
      ) : null}
      <label>
        {bodyLabel}
        <input value={values.body} maxLength={100} onChange={(event) => onChange({ body: event.target.value })} />
      </label>
      {values.kind !== "withdrawal" ? (
        <BarcodeField
          id="request-barcode"
          label="バーコード（空欄可）"
          value={values.barcode}
          onChange={(barcode) => onChange({ barcode })}
        />
      ) : null}
    </>
  )
}
