import type { FormEvent } from "react"
import { useState } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { Navigate, useParams } from "react-router"
import { ApiError, api, type CurrentUser, type Movement, type MovementContext, type StorageLocation } from "../../lib/api"
import { ErrorList } from "../auth/LoginPage"
import { DateField } from "../forms/DateField"
import { StepNumber } from "../forms/StepNumber"
import { reportActionError, useFlash } from "../shell/flash"
import { usePageHeader } from "../shell/pageHeader"
import { canMaintainMasters } from "../users/labels"
import { troubleReasonLabel } from "./labels"
import "../auth/auth.css"

function todayInput() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Tokyo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date())
}

function reductionSummary(movement: Movement, reason: string) {
  const reported = `${movement.quantity}${movement.unit}`
  const reduced = Number(movement.reduced_quantity ?? 0)
  if (reduced > 0) {
    return `${movement.item_name} ${reported} ${reason}です。（${movement.reduced_quantity}${movement.unit}調整済み）`
  }
  return `${movement.item_name} ${reported} ${reason}です。（数量未調整）`
}

const recordButtonClass =
  "inline-flex min-h-12 w-40 cursor-pointer items-center justify-center self-center border border-heading bg-heading px-4 text-base text-white hover:border-[#333] hover:bg-[#333] hover:text-white focus-visible:outline-2 focus-visible:outline-offset-[3px] focus-visible:outline-heading disabled:cursor-wait disabled:opacity-60"

export function StockReductionPage() {
  usePageHeader("在庫を減らす")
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

  if (me.isError || !me.data) return <Navigate to="/login" replace />
  if (!canMaintainMasters(me.data.user.role)) return <Navigate to="/home" replace />
  return <StockReductionForm />
}

function StockReductionForm() {
  const { movementId } = useParams()
  const queryClient = useQueryClient()
  const today = todayInput()
  const movement = useQuery({
    queryKey: ["movement", movementId],
    queryFn: () => api<{ movement: Movement }>(`/movements/${movementId}`),
    enabled: movementId !== undefined,
    retry: false,
  })
  const locations = useQuery({
    queryKey: ["storage-locations"],
    queryFn: () => api<{ storage_locations: StorageLocation[] }>("/storage_locations"),
    retry: false,
  })

  if (movement.isPending || locations.isPending) {
    return (
      <div className="auth-page">
        <p className="auth-page__lead">読み込み中</p>
      </div>
    )
  }

  if (movement.isError || !movement.data) {
    const errors = movement.error instanceof ApiError ? movement.error.errors : ["記録を読み込めませんでした。"]
    return (
      <div className="auth-page">
        <div className="auth-page__panel auth-page__panel--form">
          <ErrorList errors={errors} />
        </div>
      </div>
    )
  }

  if (!movement.data.movement.can_reduce) {
    return (
      <div className="auth-page">
        <div className="auth-page__panel auth-page__panel--form">
          <p className="auth-page__lead">この記録から在庫は減らせません。</p>
        </div>
      </div>
    )
  }

  return <ReductionFields movement={movement.data.movement} locations={locations.data?.storage_locations ?? []} today={today} onRecorded={async (next) => {
    queryClient.setQueryData(["movement", movementId], next)
    await queryClient.invalidateQueries({ queryKey: ["movements"] })
    await queryClient.invalidateQueries({ queryKey: ["movement-context"] })
    await queryClient.invalidateQueries({ queryKey: ["history"] })
  }} />
}

function ReductionFields({
  movement,
  locations,
  today,
  onRecorded,
}: {
  movement: Movement
  locations: StorageLocation[]
  today: string
  onRecorded: (next: { movement: Movement }) => Promise<void>
}) {
  const { movementId } = useParams()
  const [occurredOn, setOccurredOn] = useState(today)
  const [locationId, setLocationId] = useState(movement.storage_location_id ? String(movement.storage_location_id) : "")
  const [quantity, setQuantity] = useState(movement.remaining_quantity ?? "")
  const [note, setNote] = useState("")
  const [errors, setErrors] = useState<string[]>([])
  const [submitting, setSubmitting] = useState(false)
  const { show, dismiss } = useFlash()
  const reason = movement.trouble_reason ? troubleReasonLabel[movement.trouble_reason] : ""
  const context = useQuery({
    queryKey: ["movement-context", String(movement.item_id), locationId],
    queryFn: () => api<MovementContext>(`/movements/context?item_id=${movement.item_id}&storage_location_id=${locationId}`),
    enabled: locationId !== "",
    retry: false,
  })

  async function save(event: FormEvent) {
    event.preventDefault()
    setSubmitting(true)
    setErrors([])
    dismiss()
    try {
      await api("/movements", {
        method: "POST",
        body: {
          kind: "stock_reduction",
          occurred_on: occurredOn,
          source_movement_id: movementId,
          note,
          lines: [{ item_id: movement.item_id, storage_location_id: locationId, quantity }],
        },
      })
      const next = await api<{ movement: Movement }>(`/movements/${movementId}`)
      await onRecorded(next)
      setQuantity(next.movement.remaining_quantity ?? "")
      setNote("")
      show("記録しました。", "create")
    } catch (error) {
      reportActionError(error, "記録できませんでした。もう一度お試しください。", setErrors, show)
    } finally {
      setSubmitting(false)
    }
  }

  function clearForm() {
    setOccurredOn(today)
    setLocationId("")
    setQuantity("")
    setNote("")
    setErrors([])
    dismiss()
    show("入力を空にしました", "delete")
  }

  return (
    <div className="auth-page">
      <div className="auth-page__panel auth-page__panel--form">
        <ErrorList errors={errors} />
        <form className="auth-form" onSubmit={(event) => void save(event)}>
          <p className="auth-page__meta">{reductionSummary(movement, reason)}</p>
          <label>
            日付
            <DateField max={today} value={occurredOn} onChange={setOccurredOn} />
          </label>
          <label>
            保管場所
            <select value={locationId} onChange={(event) => setLocationId(event.target.value)} required>
              <option value="">選択してください</option>
              {locations.map((location) => (
                <option key={location.id} value={location.id}>
                  {location.name}
                </option>
              ))}
            </select>
          </label>
          {locationId !== "" && context.data ? (
            <p className="auth-page__meta">
              現在の在庫は {context.data.current_quantity} {movement.unit} です。
            </p>
          ) : null}
          <label>
            数量
            <StepNumber label="数量" value={quantity} onChange={setQuantity} />
          </label>
          <label>
            備考（任意）
            <textarea value={note} maxLength={500} onChange={(event) => setNote(event.target.value)} />
          </label>
          <div className="flex flex-nowrap justify-center gap-3">
            <button className={recordButtonClass} type="submit" disabled={submitting}>
              保存
            </button>
            <button className={recordButtonClass} type="button" disabled={submitting} onClick={clearForm}>
              空にする
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
