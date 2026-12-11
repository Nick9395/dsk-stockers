import type { FormEvent } from "react"
import { useState } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { api, type TaxRateNameGroup } from "../../lib/api"
import { todayInTokyo } from "../../lib/tokyoDate"
import { ErrorList } from "../auth/LoginPage"
import { masterButtonClass, MasterFooterLink } from "../masters/MasterActions"
import { MasterFrame } from "../masters/MasterFrame"
import { reportActionError, useFlash } from "../shell/flash"
import { usePageHeader } from "../shell/pageHeader"

const fieldClass =
  "min-h-12 border border-heading bg-white px-3 text-base text-heading focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-heading"
const labelClass = "flex min-w-40 flex-col gap-2 text-sm text-heading"
const actionClass = `${masterButtonClass} disabled:cursor-wait disabled:opacity-60`

export function TaxRatesPage() {
  return (
    <MasterFrame>
      {() => <TaxRateList />}
    </MasterFrame>
  )
}

function TaxRateList() {
  const queryClient = useQueryClient()
  const rates = useQuery({
    queryKey: ["tax-rate-names"],
    queryFn: () => api<{ tax_rate_names: TaxRateNameGroup[] }>("/tax_rate_names"),
    retry: false,
  })
  usePageHeader("税率")
  const [name, setName] = useState("")
  const [rate, setRate] = useState("")
  const [effectiveOn, setEffectiveOn] = useState(todayInTokyo)
  const [nameDrafts, setNameDrafts] = useState<Record<number, string>>({})
  const [editingId, setEditingId] = useState<number | null>(null)
  const [editRate, setEditRate] = useState("")
  const [editDate, setEditDate] = useState("")
  const [errors, setErrors] = useState<string[]>([])
  const [submitting, setSubmitting] = useState(false)
  const { show, dismiss } = useFlash()

  async function refresh() {
    await queryClient.invalidateQueries({ queryKey: ["tax-rate-names"] })
    await queryClient.invalidateQueries({ queryKey: ["tax-quote"] })
    await queryClient.invalidateQueries({ queryKey: ["items"] })
  }

  async function add(event: FormEvent) {
    event.preventDefault()
    setSubmitting(true)
    setErrors([])
    dismiss()
    try {
      await api("/tax_rates", { method: "POST", body: { name, rate, effective_on: effectiveOn } })
      setName("")
      setRate("")
      await refresh()
      show("保存しました", "create")
    } catch (error) {
      reportActionError(error, "税率を保存できませんでした。もう一度お試しください。", setErrors, show)
    } finally {
      setSubmitting(false)
    }
  }

  async function rename(group: TaxRateNameGroup) {
    const nextName = nameDrafts[group.id] ?? group.name
    setSubmitting(true)
    setErrors([])
    dismiss()
    try {
      await api(`/tax_rate_names/${group.id}`, { method: "PATCH", body: { name: nextName } })
      setNameDrafts((current) => {
        const next = { ...current }
        delete next[group.id]
        return next
      })
      await refresh()
      show("保存しました", "create")
    } catch (error) {
      reportActionError(error, "税率を保存できませんでした。もう一度お試しください。", setErrors, show)
    } finally {
      setSubmitting(false)
    }
  }

  async function saveRow(id: number) {
    setSubmitting(true)
    setErrors([])
    dismiss()
    try {
      await api(`/tax_rates/${id}`, { method: "PATCH", body: { rate: editRate, effective_on: editDate } })
      setEditingId(null)
      await refresh()
      show("保存しました", "create")
    } catch (error) {
      reportActionError(error, "税率を保存できませんでした。もう一度お試しください。", setErrors, show)
    } finally {
      setSubmitting(false)
    }
  }

  async function remove(id: number) {
    if (!window.confirm("この税率を削除します。")) return
    setSubmitting(true)
    setErrors([])
    dismiss()
    try {
      await api(`/tax_rates/${id}`, { method: "DELETE" })
      await refresh()
      show("削除しました", "delete")
    } catch (error) {
      reportActionError(error, "税率を削除できませんでした。もう一度お試しください。", setErrors, show, true)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="auth-page">
      <div className="auth-page__panel auth-page__panel--wide">
        <p className="auth-page__lead">
          名前と適用日で税率を登録します。同じ名前で適用日が違う行は、記録日以前でいちばん新しい行が使われます。名前を変えると、その税区分の物品もまとめて変わります。
        </p>
        {rates.isPending ? <p className="auth-page__lead">読み込み中</p> : null}
        {rates.isError ? <p className="auth-page__lead">税率を読み込めませんでした。</p> : null}
        {rates.data ? (
          <>
            <ErrorList errors={errors} />
            <form className="mt-6 flex flex-col gap-4" onSubmit={(event) => void add(event)}>
              <label className={labelClass}>
                名前
                <input className={fieldClass} maxLength={50} value={name} onChange={(event) => setName(event.target.value)} required />
              </label>
              <label className={labelClass}>
                税率（%）
                <input className={fieldClass} inputMode="numeric" value={rate} onChange={(event) => setRate(event.target.value)} required />
              </label>
              <label className={labelClass}>
                適用日
                <input className={fieldClass} type="date" value={effectiveOn} onChange={(event) => setEffectiveOn(event.target.value)} required />
              </label>
              <button className={actionClass} type="submit" disabled={submitting}>
                追加
              </button>
            </form>
            <div className="mt-6 flex flex-col gap-4">
              {rates.data.tax_rate_names.map((group) => (
                <section key={group.id} className="border border-heading p-3">
                  <div className="flex flex-wrap items-end gap-3">
                    <label className={labelClass}>
                      名前
                      <input
                        className={fieldClass}
                        maxLength={50}
                        value={nameDrafts[group.id] ?? group.name}
                        onChange={(event) => setNameDrafts((current) => ({ ...current, [group.id]: event.target.value }))}
                      />
                    </label>
                    <button className={actionClass} type="button" disabled={submitting} onClick={() => void rename(group)}>
                      名前を保存
                    </button>
                  </div>
                  <ul className="mt-4 flex flex-col gap-3">
                    {group.rates.map((row) => (
                      <li key={row.id} className="flex flex-wrap items-end gap-3 border-t border-heading pt-3">
                        {editingId === row.id ? (
                          <>
                            <label className={labelClass}>
                              税率（%）
                              <input className={fieldClass} inputMode="numeric" value={editRate} onChange={(event) => setEditRate(event.target.value)} required />
                            </label>
                            <label className={labelClass}>
                              適用日
                              <input className={fieldClass} type="date" value={editDate} onChange={(event) => setEditDate(event.target.value)} required />
                            </label>
                            <button className={actionClass} type="button" disabled={submitting} onClick={() => void saveRow(row.id)}>
                              保存
                            </button>
                            <button className={actionClass} type="button" disabled={submitting} onClick={() => setEditingId(null)}>
                              キャンセル
                            </button>
                          </>
                        ) : (
                          <>
                            <p className="min-h-12 text-base text-heading">
                              {formatDate(row.effective_on)}から {row.rate}%
                            </p>
                            <button
                              className={actionClass}
                              type="button"
                              disabled={submitting}
                              onClick={() => {
                                setEditingId(row.id)
                                setEditRate(String(row.rate))
                                setEditDate(row.effective_on)
                              }}
                            >
                              変更
                            </button>
                            <button className={actionClass} type="button" disabled={submitting} onClick={() => void remove(row.id)}>
                              削除
                            </button>
                          </>
                        )}
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          </>
        ) : null}
        <MasterFooterLink to="/masters">もどる</MasterFooterLink>
      </div>
    </div>
  )
}

function formatDate(value: string) {
  const [year, month, day] = value.split("-")
  return `${year}年${Number(month)}月${Number(day)}日`
}
