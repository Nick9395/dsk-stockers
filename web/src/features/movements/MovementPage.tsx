import type { FormEvent } from "react"
import { useEffect, useRef, useState } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { Link, Navigate } from "react-router"
import { ApiError, api, type CurrentUser, type Item, type Movement, type MovementContext, type MovementKind, type NamedRecord, type StorageLocation } from "../../lib/api"
import { ErrorList } from "../auth/LoginPage"
import { clearMovementDraft, readMovementDraft, writeMovementDraft, type MovementDraft, type MovementLineDraft } from "../masters/draft"
import { IncludedPrice } from "../tax/IncludedPrice"
import { usePageHeader } from "../shell/pageHeader"
import { canRecordInbound } from "../users/labels"
import "../auth/auth.css"
import "../shell/shell.css"

type Line = MovementLineDraft & { key: string }

const kindLabel: Record<MovementKind, string> = {
  inbound: "入庫",
  outbound: "出庫",
  warehouse_return: "倉庫へもどす",
}

const troubleOptions = [
  { value: "", label: "なし" },
  { value: "shortage", label: "不足" },
  { value: "damage", label: "破損" },
  { value: "wrong_delivery", label: "誤納品" },
]

function todayInput() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Tokyo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date())
}

function emptyLine(): Line {
  return {
    key: crypto.randomUUID(),
    itemId: "",
    storageLocationId: "",
    quantity: "",
    unitPrice: "",
    departmentId: "",
    purposeId: "",
  }
}

function lineFromDraft(line: MovementLineDraft): Line {
  return { ...line, key: crypto.randomUUID() }
}

function allowedKinds(role: CurrentUser["user"]["role"]): MovementKind[] {
  const kinds: MovementKind[] = []
  if (canRecordInbound(role)) kinds.push("inbound")
  kinds.push("outbound", "warehouse_return")
  return kinds
}

function lineIsEmpty(line: Line) {
  return line.itemId === "" && line.storageLocationId === "" && line.quantity === "" && line.unitPrice === "" && line.purposeId === ""
}

function movementIsMeaningful(draft: MovementDraft, today: string, routeKind: MovementKind) {
  if (draft.recordKind && draft.recordKind !== routeKind) return true
  if (draft.occurredOn !== today || draft.staffMemberId !== "" || draft.supplierName.trim() !== "" || draft.troubleReason !== "") {
    return true
  }
  if (draft.lines.length !== 1) return true
  const line = draft.lines[0]
  return [line.itemId, line.storageLocationId, line.quantity, line.unitPrice, line.departmentId, line.purposeId].some((value) => value !== "")
}

export function MovementPage({ kind }: { kind: "inbound" | "outbound" }) {
  const me = useQuery({
    queryKey: ["me"],
    queryFn: () => api<CurrentUser>("/me"),
    retry: false,
  })

  if (me.isPending) {
    return (
      <div className="auth-page">
        <p className="auth-page__lead">読み込み中</p>
      </div>
    )
  }

  if (me.isError || !me.data) {
    return <Navigate to="/login" replace />
  }

  if (kind === "inbound" && !canRecordInbound(me.data.user.role)) {
    return <Navigate to="/home" replace />
  }

  return <MovementForm key={kind} user={me.data.user} routeKind={kind} />
}

function MovementForm({ user, routeKind }: { user: CurrentUser["user"]; routeKind: "inbound" | "outbound" }) {
  const queryClient = useQueryClient()
  const today = todayInput()
  const kinds = allowedKinds(user.role)
  const saved = readMovementDraft(user, routeKind)
  const [recordKind, setRecordKind] = useState<MovementKind>(routeKind)
  usePageHeader(kindLabel[recordKind])
  const [occurredOn, setOccurredOn] = useState(saved?.occurredOn || today)
  const [staffMemberId, setStaffMemberId] = useState(saved?.staffMemberId ?? "")
  const [supplierName, setSupplierName] = useState(saved?.supplierName ?? "")
  const [troubleReason, setTroubleReason] = useState(saved?.troubleReason ?? "")
  const [lines, setLines] = useState<Line[]>(() => (saved ? saved.lines.map(lineFromDraft) : [emptyLine()]))
  const [errors, setErrors] = useState<string[]>([])
  const [warnings, setWarnings] = useState<string[]>([])
  const [notice, setNotice] = useState("")
  const [submitting, setSubmitting] = useState(false)
  const dirty = useRef(false)
  const fixedDepartment = user.role !== "admin"
  const departmentReady = !fixedDepartment || user.department_ids.length === 1
  const fixedDepartmentId = fixedDepartment && departmentReady ? String(user.department_ids[0]) : ""
  const items = useQuery({
    queryKey: ["items"],
    queryFn: () => api<{ items: Item[] }>("/items"),
    retry: false,
  })
  const locations = useQuery({
    queryKey: ["storage-locations"],
    queryFn: () => api<{ storage_locations: StorageLocation[] }>("/storage_locations"),
    retry: false,
  })
  const departments = useQuery({
    queryKey: ["departments"],
    queryFn: () => api<{ departments: NamedRecord[] }>("/departments"),
    enabled: recordKind !== "inbound",
    retry: false,
  })
  const purposes = useQuery({
    queryKey: ["purposes"],
    queryFn: () => api<{ purposes: NamedRecord[] }>("/purposes"),
    enabled: recordKind === "outbound",
    retry: false,
  })
  const staff = useQuery({
    queryKey: ["staff_members"],
    queryFn: () => api<{ staff_members: NamedRecord[] }>("/staff_members"),
    retry: false,
  })

  useEffect(() => {
    if (!dirty.current) return
    const draft: MovementDraft = {
      path: routeKind === "inbound" ? "/inbound" : "/outbound",
      recordKind,
      updatedAt: Date.now(),
      occurredOn,
      staffMemberId,
      supplierName,
      troubleReason,
      lines: lines.map((line) => ({
        itemId: line.itemId,
        storageLocationId: line.storageLocationId,
        quantity: line.quantity,
        unitPrice: line.unitPrice,
        departmentId: line.departmentId,
        purposeId: line.purposeId,
      })),
    }
    if (movementIsMeaningful(draft, today, routeKind)) writeMovementDraft(user, routeKind, draft)
    else clearMovementDraft(user, routeKind)
  }, [lines, occurredOn, recordKind, routeKind, staffMemberId, supplierName, today, troubleReason, user])

  function touch() {
    dirty.current = true
    setNotice("")
    setWarnings([])
  }

  function updateLine(key: string, patch: Partial<Line>) {
    touch()
    setLines((current) => current.map((line) => (line.key === key ? { ...line, ...patch } : line)))
  }

  async function save(event: FormEvent) {
    event.preventDefault()
    const filled = lines.filter((line) => !lineIsEmpty(line))
    if (filled.length === 0) {
      setErrors(["行を入力してください"])
      return
    }
    setSubmitting(true)
    setErrors([])
    setWarnings([])
    setNotice("")
    try {
      const result = await api<{ movements: Movement[]; warnings: string[] }>("/movements", {
        method: "POST",
        body: {
          kind: recordKind,
          occurred_on: occurredOn,
          staff_member_id: staffMemberId,
          supplier_name: recordKind === "inbound" ? supplierName : undefined,
          trouble_reason: recordKind === "inbound" ? troubleReason : undefined,
          lines: filled.map((line) => ({
            item_id: line.itemId,
            storage_location_id: line.storageLocationId,
            quantity: line.quantity,
            unit_price: recordKind === "warehouse_return" ? undefined : line.unitPrice,
            department_id: recordKind === "inbound" ? undefined : fixedDepartment ? fixedDepartmentId : line.departmentId,
            purpose_id: recordKind === "outbound" ? line.purposeId : undefined,
          })),
        },
      })
      dirty.current = false
      clearMovementDraft(user, routeKind)
      setRecordKind(routeKind)
      setOccurredOn(today)
      setStaffMemberId("")
      setSupplierName("")
      setTroubleReason("")
      setLines([emptyLine()])
      setWarnings(result.warnings)
      setNotice("記録しました。")
      await queryClient.invalidateQueries({ queryKey: ["movements"] })
      await queryClient.invalidateQueries({ queryKey: ["movement-context"] })
      await queryClient.invalidateQueries({ queryKey: ["history"] })
    } catch (error) {
      setErrors(error instanceof ApiError ? error.errors : ["記録できませんでした。もう一度お試しください。"])
    } finally {
      setSubmitting(false)
    }
  }

  const needsDepartments = recordKind !== "inbound"
  const departmentChoices = departmentChoicesFor(user, departments.data?.departments ?? [])
  const fixedDepartmentName = departments.data?.departments.find((department) => String(department.id) === fixedDepartmentId)?.name
  const listsReady = items.data && locations.data && staff.data && (!needsDepartments || departments.data) && (recordKind !== "outbound" || purposes.data)
  const listsFailed = items.isError || locations.isError || staff.isError || departments.isError || purposes.isError

  return (
    <div className="auth-page">
      <div className="auth-page__panel auth-page__panel--form">
        <p className="auth-page__meta">
          <Link to="/history">履歴</Link>
        </p>
        <ErrorList errors={errors} />
        {notice ? <p role="status">{notice}</p> : null}
        {warnings.map((warning) => (
          <p key={warning} role="status">
            {warning}
          </p>
        ))}
        {listsFailed ? <p className="auth-page__lead">選択肢を読み込めませんでした。</p> : null}
        {!listsFailed && !listsReady ? <p className="auth-page__lead">読み込み中</p> : null}
        {listsReady && items.data.items.length === 0 ? (
          <p className="auth-page__lead">
            {canRecordInbound(user.role) ? "物品がありません。登録から物品を作ってください。" : "物品がありません。担当者に登録を依頼してください。"}
          </p>
        ) : null}
        {listsReady && locations.data.storage_locations.length === 0 ? (
          <p className="auth-page__lead">
            {canRecordInbound(user.role)
              ? "保管場所がありません。登録から保管場所を作ってください。"
              : "保管場所がありません。担当者に登録を依頼してください。"}
          </p>
        ) : null}
        {listsReady && needsDepartments && fixedDepartment && !departmentReady ? (
          <p className="auth-page__lead">所属部署が1つでないため、出庫と倉庫へもどすは記録できません。契約者がユーザー管理で所属部署を1つ設定します。</p>
        ) : null}
        {listsReady ? (
          <form className="auth-form" onSubmit={(event) => void save(event)}>
            <label>
              種類
              <select
                value={recordKind}
                onChange={(event) => {
                  touch()
                  setRecordKind(event.target.value as MovementKind)
                }}
              >
                {kinds.map((value) => (
                  <option key={value} value={value}>
                    {kindLabel[value]}
                  </option>
                ))}
              </select>
            </label>
            <label>
              日付
              <input
                type="date"
                max={today}
                value={occurredOn}
                onChange={(event) => {
                  touch()
                  setOccurredOn(event.target.value)
                }}
                required
              />
            </label>
            <label>
              職員（任意）
              <select
                value={staffMemberId}
                onChange={(event) => {
                  touch()
                  setStaffMemberId(event.target.value)
                }}
              >
                <option value="">選択しない</option>
                {staff.data.staff_members.map((member) => (
                  <option key={member.id} value={member.id}>
                    {member.name}
                  </option>
                ))}
              </select>
            </label>
            {recordKind === "inbound" ? (
              <>
                <label>
                  仕入先（任意）
                  <input
                    value={supplierName}
                    maxLength={100}
                    onChange={(event) => {
                      touch()
                      setSupplierName(event.target.value)
                    }}
                  />
                </label>
                <label>
                  納品トラブル（任意）
                  <select
                    value={troubleReason}
                    onChange={(event) => {
                      touch()
                      setTroubleReason(event.target.value)
                    }}
                  >
                    {troubleOptions.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </label>
              </>
            ) : null}
            {lines.map((line, index) => (
              <fieldset className="movement-line" key={line.key}>
                <legend>{index + 1}行目</legend>
                <label>
                  物品
                  <select value={line.itemId} onChange={(event) => updateLine(line.key, { itemId: event.target.value })}>
                    <option value="">選択してください</option>
                    {items.data.items.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  保管場所
                  <select value={line.storageLocationId} onChange={(event) => updateLine(line.key, { storageLocationId: event.target.value })}>
                    <option value="">選択してください</option>
                    {locations.data.storage_locations.map((location) => (
                      <option key={location.id} value={location.id}>
                        {location.name}
                      </option>
                    ))}
                  </select>
                </label>
                <LineContext
                  itemId={line.itemId}
                  locationId={line.storageLocationId}
                  departmentId={recordKind === "inbound" ? "" : fixedDepartment ? fixedDepartmentId : line.departmentId}
                  unit={items.data.items.find((item) => String(item.id) === line.itemId)?.unit ?? ""}
                  showQuote={recordKind === "warehouse_return"}
                />
                {recordKind !== "inbound" && fixedDepartment && departmentReady ? <p className="auth-page__meta">部署は{fixedDepartmentName}です。</p> : null}
                {recordKind !== "inbound" && !fixedDepartment ? (
                  <label>
                    部署
                    <select value={line.departmentId} onChange={(event) => updateLine(line.key, { departmentId: event.target.value })}>
                      <option value="">選択してください</option>
                      {departmentChoices.map((department) => (
                        <option key={department.id} value={department.id}>
                          {department.name}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : null}
                {recordKind === "outbound" ? (
                  <label>
                    用途（任意）
                    <select value={line.purposeId} onChange={(event) => updateLine(line.key, { purposeId: event.target.value })}>
                      <option value="">未区分</option>
                      {purposes.data?.purposes.map((purpose) => (
                        <option key={purpose.id} value={purpose.id}>
                          {purpose.name}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : null}
                <label>
                  数量
                  <input inputMode="decimal" value={line.quantity} onChange={(event) => updateLine(line.key, { quantity: event.target.value })} />
                </label>
                {recordKind === "warehouse_return" ? null : (
                  <>
                    <label>
                      税抜単価（任意）
                      <input inputMode="numeric" value={line.unitPrice} onChange={(event) => updateLine(line.key, { unitPrice: event.target.value })} />
                    </label>
                    <p className="auth-page__meta">{priceHint(items.data.items, line.itemId)}</p>
                    <IncludedUnitPrice items={items.data.items} line={line} occurredOn={occurredOn} />
                  </>
                )}
                {lines.length > 1 ? (
                  <button
                    className="auth-form__secondary"
                    type="button"
                    onClick={() => {
                      touch()
                      setLines((current) => current.filter((currentLine) => currentLine.key !== line.key))
                    }}
                  >
                    この行を削除
                  </button>
                ) : null}
              </fieldset>
            ))}
            <button
              className={addLineButtonClass}
              type="button"
              onClick={() => {
                touch()
                setLines((current) => [...current, emptyLine()])
              }}
            >
              + 行追加
            </button>
            <button
              className={recordButtonClass}
              type="submit"
              disabled={submitting || (needsDepartments && fixedDepartment && !departmentReady)}
            >
              記録する
            </button>
          </form>
        ) : null}
      </div>
    </div>
  )
}

const addLineButtonClass =
  "inline-flex min-h-12 w-full cursor-pointer items-center justify-center border border-heading bg-white px-4 text-base text-heading hover:bg-heading hover:text-white focus-visible:outline-2 focus-visible:outline-offset-[3px] focus-visible:outline-heading"

const recordButtonClass =
  "inline-flex min-h-12 w-40 cursor-pointer items-center justify-center self-center border border-heading bg-heading px-4 text-base text-white hover:bg-white hover:text-heading focus-visible:outline-2 focus-visible:outline-offset-[3px] focus-visible:outline-heading disabled:cursor-wait disabled:opacity-60"

function departmentChoicesFor(user: CurrentUser["user"], departments: NamedRecord[]) {
  if (user.department_ids.length === 0) return departments
  return departments.filter((department) => user.department_ids.includes(department.id))
}

function priceHint(items: Item[], itemId: string) {
  const item = items.find((candidate) => String(candidate.id) === itemId)
  if (!item) return "空欄のときは、物品の税抜単価を使います。"
  if (item.unit_price === null) return "この物品の税抜単価は空欄です。空欄のまま記録すると0円になります。"
  return `空欄のときは、物品の税抜単価 ${item.unit_price.toLocaleString("ja-JP")} 円を使います。`
}

function IncludedUnitPrice({ items, line, occurredOn }: { items: Item[]; line: Line; occurredOn: string }) {
  const quoted = excludedForQuote(items, line)
  if (!quoted) return null
  return <IncludedPrice taxRateNameId={quoted.taxRateNameId} unitPrice={quoted.unitPrice} on={occurredOn} />
}

function excludedForQuote(items: Item[], line: Line) {
  const item = items.find((candidate) => String(candidate.id) === line.itemId)
  if (!item) return null
  const typed = line.unitPrice.trim()
  const unitPrice = typed !== "" ? typed : item.unit_price === null ? "0" : String(item.unit_price)
  return { taxRateNameId: String(item.tax_rate_name_id), unitPrice }
}

function recentText(row: MovementContext["recent"][number]) {
  const [year, month, day] = row.occurred_on.split("-")
  return `${year}年${Number(month)}月${Number(day)}日 ${kindLabel[row.kind]} ${row.quantity}${row.unit} 残${row.balance}${row.unit}`
}

function LineContext({
  itemId,
  locationId,
  departmentId,
  unit,
  showQuote,
}: {
  itemId: string
  locationId: string
  departmentId: string
  unit: string
  showQuote: boolean
}) {
  const context = useQuery({
    queryKey: ["movement-context", itemId, locationId, departmentId],
    queryFn: () => {
      const params = new URLSearchParams({ item_id: itemId, storage_location_id: locationId })
      if (departmentId !== "") params.set("department_id", departmentId)
      return api<MovementContext>(`/movements/context?${params.toString()}`)
    },
    enabled: itemId !== "" && locationId !== "",
    retry: false,
  })
  if (itemId === "" || locationId === "") return null
  if (context.isPending) return <p className="auth-page__meta">在庫を確認しています。</p>
  if (context.isError || !context.data) return <p className="auth-page__meta">在庫を確認できませんでした。</p>
  return (
    <div className="auth-page__meta">
      {context.data.recent.length === 0 ? <p>現在の在庫は {context.data.current_quantity} {unit} です。</p> : null}
      {context.data.recent.map((row) => (
        <p key={`${row.occurred_on}-${row.kind}-${row.quantity}-${row.balance}`}>{recentText(row)}</p>
      ))}
      {showQuote && context.data.return_quote ? (
        <p>
          もどせる数量は {context.data.return_quote.returnable} {unit} です。
          {context.data.return_quote.unit_price === null
            ? "単価は、この部署の出庫ができたときに決まります。"
            : `単価は ${context.data.return_quote.unit_price.toLocaleString("ja-JP")} 円です。`}
        </p>
      ) : null}
    </div>
  )
}
