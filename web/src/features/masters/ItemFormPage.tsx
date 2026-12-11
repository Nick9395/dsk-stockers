import type { FormEvent } from "react"
import { useEffect, useRef, useState } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { Link, useNavigate, useParams } from "react-router"
import { api, type CurrentUser, type Item, type TaxRateNameGroup } from "../../lib/api"
import { ErrorList } from "../auth/LoginPage"
import {
  clearItemDraft,
  emptyItemForm,
  itemDraftIsMeaningful,
  readItemDraft,
  writeItemDraft,
  type ItemFormValues,
} from "./draft"
import { todayInTokyo } from "../../lib/tokyoDate"
import { StepNumber } from "../forms/StepNumber"
import { IncludedPrice } from "../tax/IncludedPrice"
import { reportActionError, useFlash } from "../shell/flash"
import { usePageHeader } from "../shell/pageHeader"
import { kindLabel } from "./labels"
import { MasterFrame } from "./MasterFrame"

export function ItemFormPage() {
  return (
    <MasterFrame>
      {(user) => <ItemForm user={user} />}
    </MasterFrame>
  )
}

function ItemForm({ user }: { user: CurrentUser["user"] }) {
  const { itemId } = useParams()
  const isNew = itemId === undefined
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const existing = useQuery({
    queryKey: ["item", itemId],
    queryFn: () => api<{ item: Item }>(`/items/${itemId}`),
    enabled: !isNew,
    retry: false,
  })
  const taxRates = useQuery({
    queryKey: ["tax-rate-names"],
    queryFn: () => api<{ tax_rate_names: TaxRateNameGroup[] }>("/tax_rate_names"),
    retry: false,
  })
  const [values, setValues] = useState<ItemFormValues>(emptyItemForm)
  const [hydrated, setHydrated] = useState(false)
  const [errors, setErrors] = useState<string[]>([])
  const [submitting, setSubmitting] = useState(false)
  const { show, dismiss } = useFlash()
  const dirty = useRef(false)
  const path = isNew ? "/items/new" : `/items/${itemId}`
  usePageHeader(isNew ? "物品を登録" : "物品を変更")

  useEffect(() => {
    if (hydrated) return
    if (!isNew && !existing.data) return
    const draft = readItemDraft(user)
    const sameForm = draft !== null && (isNew ? draft.id === null : draft.id === Number(itemId))
    if (sameForm && draft) {
      setValues(normalizeItemForm(draft.values))
    } else if (!isNew && existing.data) {
      setValues(valuesFromItem(existing.data.item))
    }
    setHydrated(true)
  }, [existing.data, hydrated, isNew, itemId, user])

  useEffect(() => {
    if (!hydrated || !dirty.current) return
    if (isNew && !itemDraftIsMeaningful(values)) {
      clearItemDraft(user)
      return
    }
    writeItemDraft(user, {
      id: isNew ? null : Number(itemId),
      path,
      updatedAt: Date.now(),
      values,
    })
  }, [hydrated, isNew, itemId, path, user, values])

  if (!isNew && existing.isPending) {
    return (
      <div className="auth-page">
        <p className="auth-page__lead">読み込み中</p>
      </div>
    )
  }

  if (!isNew && (existing.isError || !existing.data)) {
    return (
      <div className="auth-page">
        <div className="auth-page__panel">
          <p className="auth-page__lead">物品が見つかりません。</p>
          <p className="auth-page__links">
            <Link to="/items">物品へもどる</Link>
          </p>
        </div>
      </div>
    )
  }

  function change<K extends keyof ItemFormValues>(key: K, value: ItemFormValues[K]) {
    dirty.current = true
    setValues((current) => ({ ...current, [key]: value }))
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    setSubmitting(true)
    setErrors([])
    dismiss()
    try {
      await api(isNew ? "/items" : `/items/${itemId}`, {
        method: isNew ? "POST" : "PATCH",
        body: values,
      })
      clearItemDraft(user)
      await queryClient.invalidateQueries({ queryKey: ["items"] })
      show("保存しました", "create")
      navigate("/items")
    } catch (error) {
      reportActionError(error, "物品を保存できませんでした。もう一度お試しください。", setErrors, show)
    } finally {
      setSubmitting(false)
    }
  }

  async function remove() {
    if (!itemId || !window.confirm("この物品を削除します。一覧から外れます。")) return
    setSubmitting(true)
    setErrors([])
    dismiss()
    try {
      await api(`/items/${itemId}`, { method: "DELETE" })
      clearItemDraft(user)
      await queryClient.invalidateQueries({ queryKey: ["items"] })
      show("削除しました", "delete")
      navigate("/items")
    } catch (error) {
      reportActionError(error, "物品を削除できませんでした。もう一度お試しください。", setErrors, show, true)
      setSubmitting(false)
    }
  }

  return (
    <div className="auth-page">
      <div className="auth-page__panel auth-page__panel--wide">
        <form className="auth-form" onSubmit={submit}>
          <ErrorList errors={errors} />
          <label>
            名称
            <input value={values.name} onChange={(event) => change("name", event.target.value)} required />
          </label>
          <label>
            管理種別
            <select value={values.kind} onChange={(event) => change("kind", event.target.value as ItemFormValues["kind"])}>
              {Object.entries(kindLabel).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label>
            単位
            <input value={values.unit} onChange={(event) => change("unit", event.target.value)} required />
          </label>
          <label>
            税区分
            <select value={values.tax_rate_name_id} onChange={(event) => change("tax_rate_name_id", event.target.value)} required>
              <option value="">選択してください</option>
              {taxRates.data?.tax_rate_names.map((taxName) => (
                <option key={taxName.id} value={String(taxName.id)}>
                  {taxName.name}
                </option>
              ))}
            </select>
          </label>
          {taxRates.isError ? <p className="auth-page__meta">税率を読み込めませんでした。</p> : null}
          <label>
            税抜単価（空欄可）
            <input inputMode="numeric" value={values.unit_price} onChange={(event) => change("unit_price", event.target.value)} />
          </label>
          <IncludedPrice taxRateNameId={values.tax_rate_name_id} unitPrice={values.unit_price} on={todayInTokyo()} />
          <label>
            発注点（空欄可）
            <StepNumber label="発注点（空欄可）" value={values.reorder_point} allowZero onChange={(reorderPoint) => change("reorder_point", reorderPoint)} />
          </label>
          <label>
            カテゴリー（空欄可）
            <input value={values.category} onChange={(event) => change("category", event.target.value)} />
          </label>
          <label>
            管理番号（空欄可）
            <input value={values.management_number} onChange={(event) => change("management_number", event.target.value)} />
          </label>
          <label>
            バーコード（空欄可）
            <input value={values.barcode} onChange={(event) => change("barcode", event.target.value)} />
          </label>
          <label>
            備考（空欄可）
            <textarea value={values.note} onChange={(event) => change("note", event.target.value)} />
          </label>
          <button className="auth-form__submit" type="submit" disabled={submitting}>
            保存
          </button>
        </form>
        {isNew ? null : (
          <button className="auth-form__secondary" type="button" onClick={() => void remove()} disabled={submitting}>
            この物品を削除
          </button>
        )}
        <p className="auth-page__links">
          <Link to="/items">物品へもどる</Link>
        </p>
      </div>
    </div>
  )
}

function normalizeItemForm(values: Partial<ItemFormValues>): ItemFormValues {
  return {
    ...emptyItemForm(),
    ...values,
    kind: values.kind === "loan" ? "loan" : "consumable",
    tax_rate_name_id: values.tax_rate_name_id ?? "",
  }
}

function valuesFromItem(item: Item): ItemFormValues {
  return {
    name: item.name,
    kind: item.kind,
    unit: item.unit,
    tax_rate_name_id: String(item.tax_rate_name_id),
    unit_price: item.unit_price === null ? "" : String(item.unit_price),
    reorder_point: item.reorder_point ?? "",
    category: item.category ?? "",
    management_number: item.management_number ?? "",
    barcode: item.barcode ?? "",
    note: item.note ?? "",
  }
}
