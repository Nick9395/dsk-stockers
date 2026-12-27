import type { CurrentUser } from "../../lib/api"

export type ItemFormValues = {
  name: string
  kind: "consumable" | "loan"
  unit: string
  tax_rate_name_id: string
  unit_price: string
  reorder_point: string
  category: string
  management_number: string
  barcode: string
  note: string
}

export type ItemDraft = {
  id: number | null
  path: string
  updatedAt: number
  values: ItemFormValues
}

export type LocationDraft = {
  id: number | null
  path: string
  updatedAt: number
  name: string
}

export type MovementLineDraft = {
  itemId: string
  storageLocationId: string
  quantity: string
  unitPrice: string
  departmentId: string
  purposeId: string
}

export type MovementDraft = {
  path: "/inbound" | "/outbound"
  updatedAt: number
  recordKind?: "inbound" | "outbound" | "warehouse_return" | "stocktake" | "trouble" | "request"
  occurredOn: string
  staffMemberId: string
  supplierName: string
  troubleReason: string
  note?: string
  barcode?: string
  lines: MovementLineDraft[]
}

type AccountDrafts = {
  item?: ItemDraft
  location?: LocationDraft
  inbound?: MovementDraft
  outbound?: MovementDraft
}

const STORAGE_KEY = "dsk-stockers.drafts"

export function emptyItemForm(): ItemFormValues {
  return {
    name: "",
    kind: "consumable",
    unit: "",
    tax_rate_name_id: "",
    unit_price: "",
    reorder_point: "",
    category: "",
    management_number: "",
    barcode: "",
    note: "",
  }
}

export function itemDraftIsMeaningful(values: ItemFormValues) {
  return (
    values.name.trim() !== "" ||
    values.unit.trim() !== "" ||
    values.unit_price.trim() !== "" ||
    values.reorder_point.trim() !== "" ||
    values.category.trim() !== "" ||
    values.management_number.trim() !== "" ||
    values.barcode.trim() !== "" ||
    values.note.trim() !== "" ||
    values.kind !== "consumable" ||
    (values.tax_rate_name_id ?? "") !== ""
  )
}

export function readItemDraft(user: CurrentUser["user"]) {
  return readAccount(user)?.item ?? null
}

export function writeItemDraft(user: CurrentUser["user"], draft: ItemDraft) {
  updateAccount(user, (current) => ({ ...current, item: draft }))
}

export function clearItemDraft(user: CurrentUser["user"]) {
  updateAccount(user, (current) => {
    const next = { ...current }
    delete next.item
    return next
  })
}

export function readLocationDraft(user: CurrentUser["user"]) {
  return readAccount(user)?.location ?? null
}

export function writeLocationDraft(user: CurrentUser["user"], draft: LocationDraft) {
  updateAccount(user, (current) => ({ ...current, location: draft }))
}

export function clearLocationDraft(user: CurrentUser["user"]) {
  updateAccount(user, (current) => {
    const next = { ...current }
    delete next.location
    return next
  })
}

export function readMovementDraft(user: CurrentUser["user"], kind: "inbound" | "outbound") {
  return readAccount(user)?.[kind] ?? null
}

export function writeMovementDraft(user: CurrentUser["user"], kind: "inbound" | "outbound", draft: MovementDraft) {
  updateAccount(user, (current) => ({ ...current, [kind]: draft }))
}

// 発注点の通知から入庫へ進むとき、途中の入庫下書きをこの内容で置き換える。
export function inboundDraftFromShortage(
  row: { item_id: number; storage_location_id: number; barcode: string | null },
  occurredOn: string,
): MovementDraft {
  return {
    path: "/inbound",
    updatedAt: Date.now(),
    recordKind: "inbound",
    occurredOn,
    staffMemberId: "",
    supplierName: "",
    troubleReason: "",
    note: "",
    barcode: row.barcode ?? "",
    lines: [
      {
        itemId: String(row.item_id),
        storageLocationId: String(row.storage_location_id),
        quantity: "",
        unitPrice: "",
        departmentId: "",
        purposeId: "",
      },
    ],
  }
}

export function clearMovementDraft(user: CurrentUser["user"], kind: "inbound" | "outbound") {
  updateAccount(user, (current) => {
    const next = { ...current }
    delete next[kind]
    return next
  })
}

export function clearDrafts(user: CurrentUser["user"]) {
  const key = accountKey(user)
  if (!key) return
  const store = readStore()
  delete store[key]
  writeStore(store)
}

export function pathAfterSignIn(user: CurrentUser["user"]) {
  const account = readAccount(user)
  const candidates = [account?.item, account?.location, account?.inbound, account?.outbound].filter((draft) => draft !== undefined)
  candidates.sort((left, right) => right.updatedAt - left.updatedAt)
  const path = candidates[0]?.path
  if (!path || !isRestorablePath(path)) return "/home"
  return path
}

function isRestorablePath(path: string) {
  return (
    path === "/items/new" ||
    path === "/storage-locations/new" ||
    path === "/inbound" ||
    path === "/outbound" ||
    /^\/items\/\d+$/.test(path) ||
    /^\/storage-locations\/\d+$/.test(path)
  )
}

function accountKey(user: CurrentUser["user"]) {
  const identity = user.login_id || user.email
  if (!user.company_code || !identity) return null
  return `${user.company_code}:${identity}`
}

function readAccount(user: CurrentUser["user"]) {
  const key = accountKey(user)
  if (!key) return null
  return readStore()[key] ?? null
}

function updateAccount(user: CurrentUser["user"], change: (current: AccountDrafts) => AccountDrafts) {
  const key = accountKey(user)
  if (!key) return
  const store = readStore()
  const next = change(store[key] ?? {})
  if (!next.item && !next.location && !next.inbound && !next.outbound) delete store[key]
  else store[key] = next
  writeStore(store)
}

function readStore(): Record<string, AccountDrafts> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw) as Record<string, AccountDrafts>
    return parsed && typeof parsed === "object" ? parsed : {}
  } catch {
    return {}
  }
}

function writeStore(store: Record<string, AccountDrafts>) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(store))
  } catch {
    // 端末が保存を拒んでも、ログインとマスタ登録は続ける。
  }
}
