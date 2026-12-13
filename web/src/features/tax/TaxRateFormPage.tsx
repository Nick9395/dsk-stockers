import type { FormEvent } from "react"
import { useState } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { useNavigate, useParams } from "react-router"
import { api, type TaxRateNameGroup } from "../../lib/api"
import { DateField } from "../forms/DateField"
import { ErrorList } from "../auth/LoginPage"
import { MasterBackButton, MasterFormActions } from "../masters/MasterActions"
import { MasterFrame } from "../masters/MasterFrame"
import { reportActionError, useFlash } from "../shell/flash"
import { usePageHeader } from "../shell/pageHeader"

export function TaxRateFormPage() {
  return (
    <MasterFrame>
      {() => <TaxRateForm />}
    </MasterFrame>
  )
}

function TaxRateForm() {
  const { rateId } = useParams()
  usePageHeader("税率を変更")
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const rates = useQuery({
    queryKey: ["tax-rate-names"],
    queryFn: () => api<{ tax_rate_names: TaxRateNameGroup[] }>("/tax_rate_names"),
    retry: false,
  })
  const row = findRate(rates.data?.tax_rate_names ?? [], rateId)
  const [name, setName] = useState("")
  const [rate, setRate] = useState("")
  const [effectiveOn, setEffectiveOn] = useState("")
  const [hydratedId, setHydratedId] = useState<number | null>(null)
  const [errors, setErrors] = useState<string[]>([])
  const [submitting, setSubmitting] = useState(false)
  const { show, dismiss } = useFlash()

  if (row && hydratedId !== row.id) {
    setHydratedId(row.id)
    setName(row.name)
    setRate(String(row.rate))
    setEffectiveOn(row.effective_on)
  }

  if (rates.isPending) {
    return (
      <div className="auth-page">
        <p className="auth-page__lead">読み込み中</p>
      </div>
    )
  }

  if (rates.isError || !row) {
    return (
      <div className="auth-page">
        <div className="auth-page__panel">
          <p className="auth-page__lead">税率が見つかりません。</p>
          <MasterBackButton to="/tax-rates" />
        </div>
      </div>
    )
  }

  async function refresh() {
    await queryClient.invalidateQueries({ queryKey: ["tax-rate-names"] })
    await queryClient.invalidateQueries({ queryKey: ["tax-quote"] })
    await queryClient.invalidateQueries({ queryKey: ["items"] })
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!row) return
    setSubmitting(true)
    setErrors([])
    dismiss()
    try {
      if (name !== row.name) {
        await api(`/tax_rate_names/${row.nameId}`, { method: "PATCH", body: { name } })
      }
      await api(`/tax_rates/${row.id}`, { method: "PATCH", body: { rate, effective_on: effectiveOn } })
      await refresh()
      show("保存しました", "create")
      navigate("/tax-rates")
    } catch (error) {
      reportActionError(error, "税率を保存できませんでした。もう一度お試しください。", setErrors, show)
    } finally {
      setSubmitting(false)
    }
  }

  async function remove() {
    if (!row || !window.confirm("この税率を削除します。一覧から外れます。")) return
    setSubmitting(true)
    setErrors([])
    dismiss()
    try {
      await api(`/tax_rates/${row.id}`, { method: "DELETE" })
      await refresh()
      show("削除しました", "delete")
      navigate("/tax-rates")
    } catch (error) {
      reportActionError(error, "税率を削除できませんでした。もう一度お試しください。", setErrors, show, true)
      setSubmitting(false)
    }
  }

  return (
    <div className="auth-page">
      <div className="auth-page__panel">
        <form className="auth-form" onSubmit={(event) => void submit(event)}>
          <ErrorList errors={errors} />
          <label>
            名称
            <input maxLength={50} value={name} onChange={(event) => setName(event.target.value)} required />
          </label>
          <label>
            税率（%）
            <input inputMode="numeric" value={rate} onChange={(event) => setRate(event.target.value)} required />
          </label>
          <label>
            適用開始日
            <DateField value={effectiveOn} onChange={setEffectiveOn} />
          </label>
          <MasterFormActions submitLabel="保存" backTo="/tax-rates" submitting={submitting} deleteLabel="削除" onDelete={() => void remove()} />
        </form>
      </div>
    </div>
  )
}

function findRate(groups: TaxRateNameGroup[], rateId: string | undefined) {
  const id = Number(rateId)
  for (const group of groups) {
    const rate = group.rates.find((row) => row.id === id)
    if (rate) return { id: rate.id, nameId: group.id, name: group.name, rate: rate.rate, effective_on: rate.effective_on }
  }
  return null
}
