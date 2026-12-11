import type { FormEvent } from "react"
import { useEffect, useRef, useState } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { Link, useNavigate, useParams } from "react-router"
import { api, type CurrentUser, type StorageLocation } from "../../lib/api"
import { ErrorList } from "../auth/LoginPage"
import { clearLocationDraft, readLocationDraft, writeLocationDraft } from "./draft"
import { reportActionError, useFlash } from "../shell/flash"
import { usePageHeader } from "../shell/pageHeader"
import { MasterFrame } from "./MasterFrame"

export function LocationFormPage() {
  return (
    <MasterFrame>
      {(user) => <LocationForm user={user} />}
    </MasterFrame>
  )
}

function LocationForm({ user }: { user: CurrentUser["user"] }) {
  const { locationId } = useParams()
  const isNew = locationId === undefined
  usePageHeader(isNew ? "保管場所を登録" : "保管場所を変更")
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const existing = useQuery({
    queryKey: ["storage-location", locationId],
    queryFn: () => api<{ storage_location: StorageLocation }>(`/storage_locations/${locationId}`),
    enabled: !isNew,
    retry: false,
  })
  const [name, setName] = useState("")
  const [hydrated, setHydrated] = useState(false)
  const [errors, setErrors] = useState<string[]>([])
  const [submitting, setSubmitting] = useState(false)
  const { show, dismiss } = useFlash()
  const dirty = useRef(false)
  const path = isNew ? "/storage-locations/new" : `/storage-locations/${locationId}`

  useEffect(() => {
    if (hydrated) return
    if (!isNew && !existing.data) return
    const draft = readLocationDraft(user)
    const sameForm = draft !== null && (isNew ? draft.id === null : draft.id === Number(locationId))
    if (sameForm && draft) setName(draft.name)
    else if (!isNew && existing.data) setName(existing.data.storage_location.name)
    setHydrated(true)
  }, [existing.data, hydrated, isNew, locationId, user])

  useEffect(() => {
    if (!hydrated || !dirty.current) return
    if (isNew && name.trim() === "") {
      clearLocationDraft(user)
      return
    }
    writeLocationDraft(user, {
      id: isNew ? null : Number(locationId),
      path,
      updatedAt: Date.now(),
      name,
    })
  }, [hydrated, isNew, locationId, name, path, user])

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
          <p className="auth-page__lead">保管場所が見つかりません。</p>
          <p className="auth-page__links">
            <Link to="/storage-locations">保管場所へもどる</Link>
          </p>
        </div>
      </div>
    )
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    setSubmitting(true)
    setErrors([])
    dismiss()
    try {
      await api(isNew ? "/storage_locations" : `/storage_locations/${locationId}`, {
        method: isNew ? "POST" : "PATCH",
        body: { name },
      })
      clearLocationDraft(user)
      await queryClient.invalidateQueries({ queryKey: ["storage-locations"] })
      show("保存しました", "create")
      navigate("/storage-locations")
    } catch (error) {
      reportActionError(error, "保管場所を保存できませんでした。もう一度お試しください。", setErrors, show)
    } finally {
      setSubmitting(false)
    }
  }

  async function remove() {
    if (!locationId || !window.confirm("この保管場所を削除します。一覧から外れます。")) return
    setSubmitting(true)
    setErrors([])
    dismiss()
    try {
      await api(`/storage_locations/${locationId}`, { method: "DELETE" })
      clearLocationDraft(user)
      await queryClient.invalidateQueries({ queryKey: ["storage-locations"] })
      show("削除しました", "delete")
      navigate("/storage-locations")
    } catch (error) {
      reportActionError(error, "保管場所を削除できませんでした。もう一度お試しください。", setErrors, show, true)
      setSubmitting(false)
    }
  }

  return (
    <div className="auth-page">
      <div className="auth-page__panel">
        <form className="auth-form" onSubmit={submit}>
          <ErrorList errors={errors} />
          <label>
            名称
            <input
              value={name}
              onChange={(event) => {
                dirty.current = true
                setName(event.target.value)
              }}
              required
            />
          </label>
          <button className="auth-form__submit" type="submit" disabled={submitting}>
            保存
          </button>
        </form>
        {isNew ? null : (
          <button className="auth-form__secondary" type="button" onClick={() => void remove()} disabled={submitting}>
            この保管場所を削除
          </button>
        )}
        <p className="auth-page__links">
          <Link to="/storage-locations">保管場所へもどる</Link>
        </p>
      </div>
    </div>
  )
}
