export const requestKindLabel = {
  unregistered_item: "未登録物品の登録依頼",
  registered_barcode: "登録済み物品のバーコード登録依頼",
  other: "その他",
  withdrawal: "依頼の取り下げ",
} as const

export type RequestKind = keyof typeof requestKindLabel

export function noticeDate(iso: string) {
  const [yearText, monthText, dayText] = iso.split("-")
  return `${Number(yearText)}/${Number(monthText)}/${Number(dayText)}`
}

export function requestNoticeText(
  request: { kind: string; kind_label: string; status: string; requested_on: string; withdrawal_on: string | null },
  recorder: boolean,
) {
  const withdrawing = request.status === "withdrawing"
  const date = noticeDate(withdrawing ? (request.withdrawal_on ?? request.requested_on) : request.requested_on)
  if (withdrawing) {
    return recorder ? `依頼の取り下げを出しました（${date}）` : `依頼の取り下げの依頼があります（${date}）`
  }
  if (request.kind === "other") {
    return recorder ? `その他の依頼を出しました（${date}）` : `その他の依頼があります（${date}）`
  }
  return recorder ? `${request.kind_label}を出しました（${date}）` : `${request.kind_label}があります（${date}）`
}
