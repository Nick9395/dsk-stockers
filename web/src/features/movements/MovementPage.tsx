import type { FormEvent } from "react"
import { useEffect, useRef, useState } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { Link, Navigate, useNavigate } from "react-router"
import { api, type CurrentUser, type Item, type ItemRequest, type Movement, type MovementContext, type MovementKind, type NamedRecord, type StorageLocation } from "../../lib/api"
import { BarcodeField } from "../barcode/BarcodeField"
import { BARCODE_MAX, normalizeBarcode } from "../barcode/display"
import { takeScanItem, writeScanReturn } from "../barcode/scanReturn"
import { useBarcodeTarget } from "../barcode/ScannerProvider"
import { emptyRequestForm, RequestFields, type RequestFormValues } from "../requests/RequestFields"
import { useMessageBox } from "../shell/messageBox"
import { formatDisplayDate } from "../../lib/tokyoDate"
import { ErrorList } from "../auth/LoginPage"
import { DateField } from "../forms/DateField"
import { StepNumber } from "../forms/StepNumber"
import { clearMovementDraft, readMovementDraft, writeMovementDraft, type MovementDraft, type MovementLineDraft } from "../masters/draft"
import { IncludedPrice } from "../tax/IncludedPrice"
import { HintTip } from "../shell/HintTip"
import { reportActionError, useFlash } from "../shell/flash"
import { usePageHeader } from "../shell/pageHeader"
import { canMaintainMasters, canRecordInbound } from "../users/labels"
import { movementKindLabel, movementQuantityText, troubleReasonLabel } from "./labels"
import "../auth/auth.css"
import "../shell/shell.css"

type Line = MovementLineDraft & { key: string }
type RecordKind = Exclude<MovementKind, "stock_reduction"> | "request"

const inboundPriceHint = "空欄のときは、物品の税抜単価を使います。"
const troublePriceHint = "在庫数は変わりません。税抜単価は物品の単価を記録に写します。"

const troubleOptions = [
  { value: "shortage", label: troubleReasonLabel.shortage },
  { value: "defect", label: troubleReasonLabel.defect },
  { value: "wrong_delivery", label: troubleReasonLabel.wrong_delivery },
  { value: "failure", label: troubleReasonLabel.failure },
] as const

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

function initialLines(saved: MovementDraft | null, user: CurrentUser["user"], routeKind: "inbound" | "outbound"): Line[] {
  if (!saved || saved.lines.length === 0) return [emptyLine()]
  if (saved.recordKind === "trouble") return saved.lines.map(lineFromDraft)
  if (saved.lines.length > 1) {
    writeMovementDraft(user, routeKind, { ...saved, lines: saved.lines.slice(0, 1), updatedAt: Date.now() })
  }
  return [lineFromDraft(saved.lines[0])]
}

function allowedKinds(role: CurrentUser["user"]["role"]): RecordKind[] {
  const kinds: RecordKind[] = []
  if (canRecordInbound(role)) kinds.push("inbound")
  kinds.push("outbound", "warehouse_return")
  if (canRecordInbound(role)) kinds.push("stocktake")
  kinds.push("trouble")
  if (role === "recorder") kinds.push("request")
  return kinds
}

function recordKindLabel(kind: RecordKind) {
  return kind === "request" ? "依頼" : movementKindLabel[kind]
}

function nextCount(current: string) {
  if (current.trim() === "") return "1"
  const value = Number(current)
  if (!Number.isFinite(value)) return "1"
  return String(value + 1)
}

function lineIsEmpty(line: Line) {
  return line.itemId === "" && line.storageLocationId === "" && line.quantity === "" && line.unitPrice === "" && line.purposeId === ""
}

function movementIsMeaningful(draft: MovementDraft, today: string, routeKind: RecordKind, defaultLocationId: string) {
  if (draft.recordKind && draft.recordKind !== routeKind) return true
  if (draft.occurredOn !== today || draft.staffMemberId !== "" || draft.supplierName.trim() !== "" || draft.troubleReason !== "" || (draft.note ?? "").trim() !== "" || (draft.barcode ?? "").trim() !== "") {
    return true
  }
  if (draft.lines.length !== 1) return true
  const line = draft.lines[0]
  const locationId = line.storageLocationId === defaultLocationId ? "" : line.storageLocationId
  return [line.itemId, locationId, line.quantity, line.unitPrice, line.departmentId, line.purposeId].some((value) => value !== "")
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
  const navigate = useNavigate()
  const today = todayInput()
  const kinds = allowedKinds(user.role)
  const saved = readMovementDraft(user, routeKind)
  const [recordKind, setRecordKind] = useState<RecordKind>(routeKind)
  usePageHeader(recordKindLabel(recordKind), null, recordKind === "trouble" ? troublePriceHint : null)
  const [occurredOn, setOccurredOn] = useState(saved?.occurredOn || today)
  const [staffMemberId, setStaffMemberId] = useState(saved?.staffMemberId ?? "")
  const [supplierName, setSupplierName] = useState(saved?.supplierName ?? "")
  const [troubleReason, setTroubleReason] = useState(saved?.troubleReason ?? "")
  const [note, setNote] = useState(saved?.note ?? "")
  const [lines, setLines] = useState<Line[]>(() => initialLines(saved, user, routeKind))
  const [barcode, setBarcode] = useState(saved?.barcode ?? "")
  const [requestForm, setRequestForm] = useState<RequestFormValues>(emptyRequestForm)
  const [requestReturnKind, setRequestReturnKind] = useState<RecordKind | null>(null)
  const [errors, setErrors] = useState<string[]>([])
  const [warnings, setWarnings] = useState<string[]>([])
  const { show, dismiss } = useFlash()
  const { confirm } = useMessageBox()
  const [reduceTo, setReduceTo] = useState<string | null>(null)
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
  const requests = useQuery({
    queryKey: ["item-requests"],
    queryFn: () => api<{ item_requests: ItemRequest[] }>("/item_requests"),
    enabled: user.role === "recorder",
    retry: false,
  })
  const defaultLocationId = locations.data?.storage_locations.length === 1 ? String(locations.data.storage_locations[0].id) : ""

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
      note,
      barcode,
      lines: lines.map((line) => ({
        itemId: line.itemId,
        storageLocationId: line.storageLocationId,
        quantity: line.quantity,
        unitPrice: line.unitPrice,
        departmentId: line.departmentId,
        purposeId: line.purposeId,
      })),
    }
    if (movementIsMeaningful(draft, today, routeKind, defaultLocationId)) writeMovementDraft(user, routeKind, draft)
    else clearMovementDraft(user, routeKind)
  }, [barcode, defaultLocationId, lines, note, occurredOn, recordKind, routeKind, staffMemberId, supplierName, today, troubleReason, user])

  useEffect(() => {
    if (defaultLocationId === "") return
    setLines((current) => current.map((line) => (line.storageLocationId === "" ? { ...line, storageLocationId: defaultLocationId } : line)))
  }, [defaultLocationId])

  useEffect(() => {
    const itemId = takeScanItem()
    if (itemId === null || !items.data) return
    const item = items.data.items.find((candidate) => candidate.id === itemId)
    if (!item) return
    setLines((current) =>
      current.map((line, index) =>
        index === 0
          ? { ...line, itemId: String(item.id), quantity: line.quantity === "" ? "1" : line.quantity }
          : line,
      ),
    )
    if (item.barcode) setBarcode(item.barcode)
  }, [items.data])

  function touch() {
    dirty.current = true
    dismiss()
    setWarnings([])
    setReduceTo(null)
  }

  function clearForm() {
    dirty.current = false
    clearMovementDraft(user, routeKind)
    setRecordKind(routeKind)
    setOccurredOn(today)
    setStaffMemberId("")
    setSupplierName("")
    setTroubleReason("")
    setNote("")
    setLines([defaultLocationId === "" ? emptyLine() : { ...emptyLine(), storageLocationId: defaultLocationId }])
    setBarcode("")
    setRequestForm(emptyRequestForm())
    setRequestReturnKind(null)
    setErrors([])
    setWarnings([])
    setReduceTo(null)
    dismiss()
    show("入力を空にしました", "delete")
  }

  function changeKind(next: RecordKind) {
    touch()
    setRecordKind(next)
    setLines((current) => current.slice(0, 1))
    if (next === "request") {
      setRequestForm(emptyRequestForm())
      setRequestReturnKind(null)
    }
  }

  async function applyScan(raw: string) {
    const code = normalizeBarcode(raw)
    if (code === "") return
    if (code.length > BARCODE_MAX) {
      setErrors(["バーコードは255文字以内で入力してください"])
      return
    }
    setBarcode(code)
    if (recordKind === "request") {
      setRequestForm((current) => ({ ...current, barcode: code }))
      return
    }
    const item = items.data?.items.find((candidate) => candidate.barcode === code)
    if (!item) {
      if (canMaintainMasters(user.role)) {
        writeScanReturn({ path: routeKind === "inbound" ? "/inbound" : "/outbound", recordKind })
        navigate(`/items/new?barcode=${encodeURIComponent(code)}&returnTo=${routeKind === "inbound" ? "/inbound" : "/outbound"}`)
        return
      }
      touch()
      setRequestReturnKind(recordKind)
      setRecordKind("request")
      setRequestForm({ ...emptyRequestForm(), kind: "unregistered_item", barcode: code })
      return
    }

    const line = lines[0]
    if (line.itemId !== "" && line.itemId !== String(item.id)) {
      const accepted = await confirm("読み取ったバーコードは別の物品です。切り替えてよろしいですか？")
      if (!accepted) return
      touch()
      updateLine(line.key, { itemId: String(item.id), quantity: "1" })
      return
    }
    touch()
    if (line.itemId === String(item.id)) {
      updateLine(line.key, { quantity: nextCount(line.quantity) })
      return
    }
    updateLine(line.key, { itemId: String(item.id), quantity: line.quantity === "" ? "1" : line.quantity })
  }

  useBarcodeTarget((code) => {
    void applyScan(code)
  }, Boolean(items.data))

  function updateLine(key: string, patch: Partial<Line>) {
    touch()
    setLines((current) => current.map((line) => (line.key === key ? { ...line, ...patch } : line)))
  }

  async function save(event: FormEvent) {
    event.preventDefault()
    if (recordKind === "request") {
      await saveRequest()
      return
    }
    const filled = lines.filter((line) => !lineIsEmpty(line))
    if (filled.length === 0) {
      setErrors(["行を入力してください"])
      return
    }
    if (recordKind === "trouble" && filled.length > 1) {
      setErrors(["トラブル記録は1件につき1つの物品です"])
      return
    }
    setSubmitting(true)
    setErrors([])
    setWarnings([])
    dismiss()
    try {
      const result = await api<{ movements: Movement[]; warnings: string[] }>("/movements", {
        method: "POST",
        body: {
          kind: recordKind,
          occurred_on: occurredOn,
          staff_member_id: staffMemberId,
          supplier_name: recordKind === "inbound" || recordKind === "trouble" ? supplierName : undefined,
          trouble_reason: recordKind === "trouble" ? troubleReason : undefined,
          note: recordKind === "trouble" ? note : undefined,
          lines: filled.map((line) => ({
            item_id: line.itemId,
            storage_location_id: line.storageLocationId,
            quantity: line.quantity,
            unit_price: recordKind === "inbound" ? line.unitPrice : undefined,
            department_id: recordKind === "inbound" || recordKind === "stocktake" ? undefined : recordKind === "trouble" ? line.departmentId : fixedDepartment ? fixedDepartmentId : line.departmentId,
            purpose_id: recordKind === "outbound" ? line.purposeId : undefined,
          })),
        },
      })
      const created = result.movements[0]
      const reducible = recordKind === "trouble" && (troubleReason === "defect" || troubleReason === "wrong_delivery") && canMaintainMasters(user.role)
      dirty.current = false
      clearMovementDraft(user, routeKind)
      setRecordKind(routeKind)
      setOccurredOn(today)
      setStaffMemberId("")
      setSupplierName("")
      setTroubleReason("")
      setNote("")
      setLines([defaultLocationId === "" ? emptyLine() : { ...emptyLine(), storageLocationId: defaultLocationId }])
      setWarnings(result.warnings)
      show("記録しました。", "create")
      setReduceTo(reducible && created ? `/movements/${created.id}/reduce` : null)
      setBarcode("")
      await queryClient.invalidateQueries({ queryKey: ["movements"] })
      await queryClient.invalidateQueries({ queryKey: ["movement-context"] })
      await queryClient.invalidateQueries({ queryKey: ["history"] })
    } catch (error) {
      reportActionError(error, "記録できませんでした。もう一度お試しください。", setErrors, show)
    } finally {
      setSubmitting(false)
    }
  }

  const departmentLocked = (recordKind === "outbound" || recordKind === "warehouse_return") && fixedDepartment && !departmentReady
  const needsDepartments = recordKind !== "inbound" && recordKind !== "stocktake" && recordKind !== "request"
  const departmentChoices = departmentChoicesFor(user, departments.data?.departments ?? [])
  const fixedDepartmentName = departments.data?.departments.find((department) => String(department.id) === fixedDepartmentId)?.name
  const listsReady = items.data && locations.data && staff.data && (!needsDepartments || departments.data) && (recordKind !== "outbound" || purposes.data) && (recordKind !== "request" || requests.data)

  async function saveRequest() {
    if (requestForm.kind === "") {
      setErrors(["要件を選んでください"])
      return
    }
    if (requestForm.kind === "registered_barcode" && requestForm.itemId === "") {
      setErrors(["物品を選んでください"])
      return
    }
    if (requestForm.kind === "withdrawal" && requestForm.targetRequestId === "") {
      setErrors(["取り下げる依頼を選んでください"])
      return
    }
    setSubmitting(true)
    setErrors([])
    dismiss()
    try {
      await api("/item_requests", {
        method: "POST",
        body: {
          kind: requestForm.kind,
          requested_on: occurredOn,
          staff_member_id: staffMemberId,
          body: requestForm.body,
          barcode: requestForm.barcode,
          item_id: requestForm.itemId,
          target_request_id: requestForm.targetRequestId,
        },
      })
      await queryClient.invalidateQueries({ queryKey: ["item-requests"] })
      show("依頼しました", "create")
      setRequestForm(emptyRequestForm())
      setBarcode("")
      if (requestReturnKind) {
        setRecordKind(requestReturnKind)
        setRequestReturnKind(null)
      }
    } catch (error) {
      reportActionError(error, "依頼できませんでした。もう一度お試しください。", setErrors, show)
    } finally {
      setSubmitting(false)
    }
  }
  const listsFailed = items.isError || locations.isError || staff.isError || departments.isError || purposes.isError || requests.isError

  return (
    <div className="auth-page">
      <div className="auth-page__panel auth-page__panel--form">
        <ErrorList errors={errors} />
        {reduceTo ? (
          <p>
            <Link className={recordButtonClass} to={reduceTo}>
              在庫を減らす
            </Link>
          </p>
        ) : null}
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
        {listsReady && recordKind !== "trouble" && locations.data.storage_locations.length === 0 ? (
          <p className="auth-page__lead">
            {canRecordInbound(user.role)
              ? "保管場所がありません。登録から保管場所を作ってください。"
              : "保管場所がありません。担当者に登録を依頼してください。"}
          </p>
        ) : null}
        {listsReady && departmentLocked ? (
          <p className="auth-page__lead">所属部署が1つでないため、出庫と倉庫へもどすは記録できません。契約者がユーザー管理で所属部署を1つ設定します。</p>
        ) : null}
        {listsReady ? (
          <form className="auth-form" onSubmit={(event) => void save(event)}>
            <div className="movement-meta">
              <label>
                種類
                <select
                  value={recordKind}
                  onChange={(event) => changeKind(event.target.value as RecordKind)}
                >
                  {kinds.map((value) => (
                    <option key={value} value={value}>
                      {recordKindLabel(value)}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                日付
                <DateField
                  max={today}
                  value={occurredOn}
                  onChange={(next) => {
                    touch()
                    setOccurredOn(next)
                  }}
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
            </div>
            {recordKind === "request" ? (
              <RequestFields
                values={requestForm}
                items={items.data.items}
                pendingRequests={requests.data?.item_requests ?? []}
                onChange={(patch) => {
                  touch()
                  setRequestForm((current) => ({ ...current, ...patch }))
                }}
              />
            ) : null}
            {recordKind !== "request" ? (
              <BarcodeField
                id="movement-barcode"
                label="バーコード（空欄可）"
                value={barcode}
                onChange={setBarcode}
                onScan={(code) => void applyScan(code)}
              />
            ) : null}
            {recordKind === "inbound" || recordKind === "trouble" ? (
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
            ) : null}
            {recordKind === "trouble" ? (
              <>
                <label>
                  内容
                  <select
                    value={troubleReason}
                    required
                    onChange={(event) => {
                      touch()
                      setTroubleReason(event.target.value)
                    }}
                  >
                    <option value="">選択してください</option>
                    {troubleOptions.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  備考（任意）
                  <textarea
                    value={note}
                    maxLength={500}
                    onChange={(event) => {
                      touch()
                      setNote(event.target.value)
                    }}
                  />
                </label>
              </>
            ) : null}
            {recordKind === "request" ? null : recordKind === "trouble" ? (
              lines.map((line) => (
                <fieldset className="movement-line" key={line.key}>
                  <legend>記録</legend>
                  <label>
                    品名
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
                    保管場所（任意）
                    <select value={line.storageLocationId} onChange={(event) => updateLine(line.key, { storageLocationId: event.target.value })}>
                      <option value="">選択しない</option>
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
                    departmentId=""
                    unit={items.data.items.find((item) => String(item.id) === line.itemId)?.unit ?? ""}
                    showQuote={false}
                  />
                  <label>
                    部署（任意）
                    <select value={line.departmentId} onChange={(event) => updateLine(line.key, { departmentId: event.target.value })}>
                      <option value="">選択しない</option>
                      {departmentChoices.map((department) => (
                        <option key={department.id} value={department.id}>
                          {department.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    数量
                    <StepNumber label="数量" value={line.quantity} onChange={(quantity) => updateLine(line.key, { quantity })} />
                  </label>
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
              ))
            ) : (
              <StockFields
                line={lines[0]}
                recordKind={recordKind}
                items={items.data.items}
                locations={locations.data.storage_locations}
                departments={departmentChoices}
                purposes={purposes.data?.purposes ?? []}
                fixedDepartment={fixedDepartment}
                departmentReady={departmentReady}
                fixedDepartmentId={fixedDepartmentId}
                fixedDepartmentName={fixedDepartmentName}
                occurredOn={occurredOn}
                onChange={(patch) => updateLine(lines[0].key, patch)}
              />
            )}
            <div className="flex flex-nowrap justify-center gap-3">
              <button className={recordButtonClass} type="submit" disabled={submitting || (recordKind !== "request" && departmentLocked)}>
                {recordKind === "request" ? "依頼する" : "保存"}
              </button>
              <button className={recordButtonClass} type="button" disabled={submitting} onClick={clearForm}>
                空にする
              </button>
            </div>
          </form>
        ) : null}
      </div>
    </div>
  )
}

const recordButtonClass =
  "inline-flex min-h-12 w-40 cursor-pointer items-center justify-center self-center border border-heading bg-heading px-4 text-base text-white hover:border-[#333] hover:bg-[#333] hover:text-white focus-visible:outline-2 focus-visible:outline-offset-[3px] focus-visible:outline-heading disabled:cursor-wait disabled:opacity-60"

function StockFields({
  line,
  recordKind,
  items,
  locations,
  departments,
  purposes,
  fixedDepartment,
  departmentReady,
  fixedDepartmentId,
  fixedDepartmentName,
  occurredOn,
  onChange,
}: {
  line: Line
  recordKind: Exclude<RecordKind, "trouble" | "request">
  items: Item[]
  locations: StorageLocation[]
  departments: NamedRecord[]
  purposes: NamedRecord[]
  fixedDepartment: boolean
  departmentReady: boolean
  fixedDepartmentId: string
  fixedDepartmentName: string | undefined
  occurredOn: string
  onChange: (patch: Partial<Line>) => void
}) {
  const usesDepartment = recordKind === "outbound" || recordKind === "warehouse_return"
  const departmentId = usesDepartment ? (fixedDepartment ? fixedDepartmentId : line.departmentId) : ""
  return (
    <>
      <div className="movement-pair">
        <label>
          品名
          <select value={line.itemId} onChange={(event) => onChange({ itemId: event.target.value })}>
            <option value="">選択してください</option>
            {items.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          保管場所
          <select value={line.storageLocationId} onChange={(event) => onChange({ storageLocationId: event.target.value })}>
            <option value="">選択してください</option>
            {locations.map((location) => (
              <option key={location.id} value={location.id}>
                {location.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      <LineContext
        itemId={line.itemId}
        locationId={line.storageLocationId}
        departmentId={departmentId}
        unit={items.find((item) => String(item.id) === line.itemId)?.unit ?? ""}
        showQuote={recordKind === "warehouse_return"}
        occurredOn={occurredOn}
        compareOnDate={recordKind === "stocktake"}
      />
      {usesDepartment && fixedDepartment && departmentReady ? <p className="auth-page__meta">部署は{fixedDepartmentName}です。</p> : null}
      {usesDepartment && !fixedDepartment ? (
        <label>
          部署
          <select value={line.departmentId} onChange={(event) => onChange({ departmentId: event.target.value })}>
            <option value="">選択してください</option>
            {departments.map((department) => (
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
          <select value={line.purposeId} onChange={(event) => onChange({ purposeId: event.target.value })}>
            <option value="">未区分</option>
            {purposes.map((purpose) => (
              <option key={purpose.id} value={purpose.id}>
                {purpose.name}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      {recordKind === "stocktake" ? (
        <label>
          実数
          <StepNumber label="実数" allowZero value={line.quantity} onChange={(quantity) => onChange({ quantity })} />
        </label>
      ) : recordKind === "inbound" ? (
        <>
          <div className="movement-pair">
            <label>
              数量
              <StepNumber label="数量" value={line.quantity} onChange={(quantity) => onChange({ quantity })} />
            </label>
            <label>
              <span className="hint-heading">
                税抜単価（任意）
                <HintTip text={inboundPriceHint} />
              </span>
              <input aria-label="税抜単価（任意）" inputMode="numeric" value={line.unitPrice} onChange={(event) => onChange({ unitPrice: event.target.value })} />
            </label>
          </div>
          <IncludedUnitPrice items={items} line={line} occurredOn={occurredOn} />
        </>
      ) : (
        <label>
          数量
          <StepNumber label="数量" value={line.quantity} onChange={(quantity) => onChange({ quantity })} />
        </label>
      )}
    </>
  )
}

function departmentChoicesFor(user: CurrentUser["user"], departments: NamedRecord[]) {
  if (user.department_ids.length === 0) return departments
  return departments.filter((department) => user.department_ids.includes(department.id))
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
  const amount = movementQuantityText(row.kind, row.quantity, row.unit)
  return `${formatDisplayDate(row.occurred_on)} ${movementKindLabel[row.kind]} ${amount} 残${row.balance}${row.unit}`
}

function LineContext({
  itemId,
  locationId,
  departmentId,
  unit,
  showQuote,
  occurredOn = "",
  compareOnDate = false,
}: {
  itemId: string
  locationId: string
  departmentId: string
  unit: string
  showQuote: boolean
  occurredOn?: string
  compareOnDate?: boolean
}) {
  const context = useQuery({
    queryKey: ["movement-context", itemId, locationId, departmentId, compareOnDate ? occurredOn : ""],
    queryFn: () => {
      const params = new URLSearchParams({ item_id: itemId, storage_location_id: locationId })
      if (departmentId !== "") params.set("department_id", departmentId)
      if (compareOnDate && occurredOn !== "") params.set("occurred_on", occurredOn)
      return api<MovementContext>(`/movements/context?${params.toString()}`)
    },
    enabled: itemId !== "" && locationId !== "" && (!compareOnDate || occurredOn !== ""),
    retry: false,
  })
  if (itemId === "" || locationId === "") return null
  if (context.isPending) return <p className="auth-page__meta">在庫を確認しています。</p>
  if (context.isError || !context.data) return <p className="auth-page__meta">在庫を確認できませんでした。</p>
  return (
    <div className="auth-page__meta">
      {compareOnDate && context.data.balance_on !== null ? <p>{`この日付の残りは ${context.data.balance_on}${unit} です。`}</p> : null}
      {!compareOnDate && context.data.recent.length === 0 ? <p>現在の在庫は {context.data.current_quantity} {unit} です。</p> : null}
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
