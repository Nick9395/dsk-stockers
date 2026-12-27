export class ApiError extends Error {
  status: number
  errors: string[]

  constructor(status: number, errors: string[]) {
    super(errors[0] ?? "操作に失敗しました。もう一度お試しください。")
    this.name = "ApiError"
    this.status = status
    this.errors = errors
  }
}

type RequestOptions = {
  method?: string
  body?: unknown
}

let csrfToken: string | null = null

// 開発は空のまま相対パス /api を使う。本番のビルドだけ API のオリジンを入れる。
const apiOrigin = (import.meta.env.VITE_API_ORIGIN ?? "").replace(/\/$/, "")

function apiUrl(path: string) {
  return `${apiOrigin}/api${path}`
}

function requestCredentials(): RequestCredentials {
  return apiOrigin === "" ? "same-origin" : "include"
}

async function ensureCsrfToken() {
  if (csrfToken) return csrfToken

  const response = await fetch(apiUrl("/csrf"), {
    credentials: requestCredentials(),
    headers: { Accept: "application/json" },
  })
  if (!response.ok) {
    throw new ApiError(response.status, ["ページを再読み込みして、もう一度操作してください"])
  }
  const data = (await response.json()) as { csrf_token: string }
  csrfToken = data.csrf_token
  return csrfToken
}

export async function api<T>(path: string, options: RequestOptions = {}, retried = false): Promise<T> {
  const method = options.method ?? "GET"
  const headers: Record<string, string> = { Accept: "application/json" }
  if (options.body !== undefined) {
    headers["Content-Type"] = "application/json"
  }
  if (method !== "GET") {
    headers["X-CSRF-Token"] = await ensureCsrfToken()
  }

  const response = await fetch(apiUrl(path), {
    method,
    credentials: requestCredentials(),
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  })

  if (response.status === 403 && method !== "GET" && !retried) {
    csrfToken = null
    return api<T>(path, options, true)
  }

  if (response.status === 204) {
    return undefined as T
  }

  const text = await response.text()
  const data = text ? (JSON.parse(text) as { errors?: string[] }) : null
  if (!response.ok) {
    throw new ApiError(response.status, data?.errors ?? ["操作に失敗しました。もう一度お試しください。"])
  }
  return data as T
}

export async function apiForm<T>(path: string, body: FormData, retried = false): Promise<T> {
  const headers: Record<string, string> = {
    Accept: "application/json",
    "X-CSRF-Token": await ensureCsrfToken(),
  }
  const response = await fetch(apiUrl(path), {
    method: "POST",
    credentials: requestCredentials(),
    headers,
    body,
  })
  if (response.status === 403 && !retried) {
    csrfToken = null
    return apiForm<T>(path, body, true)
  }
  const text = await response.text()
  const data = text ? (JSON.parse(text) as { errors?: string[] }) : null
  if (!response.ok) {
    throw new ApiError(response.status, data?.errors ?? ["操作に失敗しました。もう一度お試しください。"])
  }
  return data as T
}

export async function apiBlob(path: string): Promise<Blob> {
  const response = await fetch(apiUrl(path), {
    credentials: requestCredentials(),
    headers: { Accept: "*/*" },
  })
  if (!response.ok) {
    const text = await response.text()
    const data = text ? (JSON.parse(text) as { errors?: string[] }) : null
    throw new ApiError(response.status, data?.errors ?? ["操作に失敗しました。もう一度お試しください。"])
  }
  return response.blob()
}

export type CurrentUser = {
  user: {
    email: string | null
    login_id: string | null
    display_name: string | null
    role: "admin" | "editor" | "recorder" | null
    company_code: string | null
    department_ids: number[]
  }
}

export type Item = {
  id: number
  name: string
  kind: "consumable" | "loan"
  unit: string
  tax_rate_name_id: number
  tax_rate_name: string
  unit_price: number | null
  reorder_point: string | null
  category: string | null
  management_number: string | null
  barcode: string | null
  note: string | null
}

export type StorageLocation = {
  id: number
  name: string
}

export type Account = {
  id: number
  role: "admin" | "editor" | "recorder"
  email: string | null
  login_id: string | null
  display_name: string | null
  department_ids: number[]
}

export type NamedRecord = {
  id: number
  name: string
}

export type MovementKind = "inbound" | "outbound" | "warehouse_return" | "stocktake" | "trouble" | "stock_reduction"

export type TroubleReason = "shortage" | "defect" | "wrong_delivery" | "failure"

export type Movement = {
  id: number
  kind: MovementKind
  occurred_on: string
  item_id: number
  item_name: string
  unit: string
  storage_location_id: number | null
  storage_location_name: string | null
  department_name: string | null
  purpose_name: string | null
  staff_member_name: string | null
  quantity: string
  unit_price: number
  tax_included_amount: number
  supplier_name: string | null
  trouble_reason: TroubleReason | null
  note: string | null
  reduced_quantity: string | null
  remaining_quantity: string | null
  can_reduce: boolean
  can_delete: boolean
}

export type HistoryEntry = {
  entry_type: "movement" | "deletion"
  id: number
  kind: MovementKind | "deletion"
  occurred_on: string
  item_name: string
  unit: string
  quantity: string
  storage_location_name: string | null
  department_name: string | null
  purpose_name: string | null
  staff_member_name: string | null
  trouble_reason: TroubleReason | null
  reduced_quantity: string | null
  can_reduce: boolean
  unit_price: number | null
  tax_category: string | null
  tax_rate: number | null
  tax_excluded_amount: number | null
  tax_amount: number | null
  tax_included_amount: number | null
  supplier_name: string | null
  note: string | null
  recorded_by_name: string | null
  balance: string | null
  can_delete: boolean
  deleted_by_name: string | null
  deleted_kind?: MovementKind
}

export type TaxRateRow = {
  id: number
  rate: number
  effective_on: string
}

export type TaxRateNameGroup = {
  id: number
  name: string
  rates: TaxRateRow[]
}

export type ItemRequest = {
  id: number
  kind: "unregistered_item" | "registered_barcode" | "other"
  kind_label: string
  requested_on: string
  body: string
  barcode: string | null
  item_id: number | null
  item_name: string | null
  staff_member_id: number | null
  staff_member_name: string | null
  requester_name: string | null
  status: "open" | "withdrawing" | "completed" | "dismissed" | "withdrawn"
  withdrawal_on: string | null
  withdrawal_reason: string
}

export type TaxQuote = {
  included_unit_price: number
  rate: number
  tax_rate_name: string
}

export type MovementContext = {
  recent: {
    occurred_on: string
    kind: MovementKind
    quantity: string
    unit: string
    balance: string
  }[]
  current_quantity: string
  balance_on: string | null
  return_quote: { unit_price: number | null; returnable: string } | null
}
