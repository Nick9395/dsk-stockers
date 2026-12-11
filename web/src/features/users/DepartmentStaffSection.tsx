import type { FormEvent } from "react"
import { useState } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { api, type CurrentUser, type NamedRecord } from "../../lib/api"
import { reportActionError, useFlash } from "../shell/flash"
import { canMaintainMasters } from "./labels"

type DepartmentStaff = {
  departments: Array<NamedRecord & { staff_member_ids: number[] }>
  staff_members: NamedRecord[]
}

export function DepartmentStaffSection({
  user,
  onError,
}: {
  user: CurrentUser["user"]
  onError: (errors: string[]) => void
}) {
  const queryClient = useQueryClient()
  const assignment = useQuery({
    queryKey: ["department-staff"],
    queryFn: () => api<DepartmentStaff>("/department_staff"),
    retry: false,
  })
  const [choice, setChoice] = useState<Record<number, number[]> | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const { show, dismiss } = useFlash()

  if (assignment.isPending) return <p className="auth-page__lead">読み込み中</p>
  if (assignment.isError || !assignment.data) return <p className="auth-page__lead">所属職員を読み込めませんでした。</p>

  if (user.role !== "admin" && assignment.data.departments.length === 0) {
    return <p className="auth-page__lead">所属する部署がありません。契約者がユーザー管理で部署を設定します。</p>
  }

  function selectedIds(departmentId: number, saved: number[]) {
    return choice?.[departmentId] ?? saved
  }

  function toggle(departmentId: number, saved: number[], staffId: number) {
    setChoice((current) => {
      const base = current?.[departmentId] ?? saved
      const next = base.includes(staffId) ? base.filter((id) => id !== staffId) : [...base, staffId]
      return { ...(current ?? {}), [departmentId]: next }
    })
  }

  async function save(event: FormEvent) {
    event.preventDefault()
    if (!assignment.data) return
    setSubmitting(true)
    onError([])
    dismiss()
    try {
      await api("/department_staff", {
        method: "PATCH",
        body: {
          assignments: assignment.data.departments.map((department) => ({
            department_id: department.id,
            staff_member_ids: selectedIds(department.id, department.staff_member_ids),
          })),
        },
      })
      setChoice(null)
      await queryClient.invalidateQueries({ queryKey: ["department-staff"] })
      show("所属職員を保存しました。", "create")
    } catch (error) {
      reportActionError(error, "所属職員を保存できませんでした。もう一度お試しください。", onError, show)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <form className="auth-form" onSubmit={(event) => void save(event)}>
      <h2 className="auth-form__heading">部署の職員</h2>
      <p className="auth-page__lead">職員名の追加と変更は、登録の職員で行います。</p>
      {assignment.data.departments.length === 0 ? <p className="auth-page__lead">部署はまだありません。</p> : null}
      {assignment.data.staff_members.length === 0 ? (
        <p className="auth-page__lead">
          {canMaintainMasters(user.role) ? "職員はまだありません。登録から職員を作ってください。" : "職員はまだありません。"}
        </p>
      ) : null}
      {assignment.data.departments.map((department) => (
        <fieldset className="movement-line" key={department.id}>
          <legend>{department.name}</legend>
          <div className="choice-list">
            {assignment.data?.staff_members.map((member) => (
              <label key={member.id}>
                <input
                  type="checkbox"
                  checked={selectedIds(department.id, department.staff_member_ids).includes(member.id)}
                  onChange={() => toggle(department.id, department.staff_member_ids, member.id)}
                />
                {member.name}
              </label>
            ))}
          </div>
        </fieldset>
      ))}
      <button className="auth-form__submit" type="submit" disabled={submitting || assignment.data.departments.length === 0}>
        所属職員を保存
      </button>
    </form>
  )
}
