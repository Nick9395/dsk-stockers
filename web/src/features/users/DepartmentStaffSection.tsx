import type { FormEvent, ReactNode } from "react"
import { useEffect, useState } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { api, type CurrentUser, type NamedRecord } from "../../lib/api"
import { ErrorList } from "../auth/LoginPage"
import { reportActionError, useFlash } from "../shell/flash"
import { canMaintainMasters } from "./labels"

type DepartmentStaff = {
  departments: Array<NamedRecord & { staff_member_ids: number[] }>
  staff_members: NamedRecord[]
}

export function DepartmentStaffSection({
  user,
  buttonClass,
  toggleClass,
  dashboard,
}: {
  user: CurrentUser["user"]
  buttonClass: string
  toggleClass: string
  dashboard: ReactNode
}) {
  const queryClient = useQueryClient()
  const assignment = useQuery({
    queryKey: ["department-staff"],
    queryFn: () => api<DepartmentStaff>("/department_staff"),
    retry: false,
  })
  const [choice, setChoice] = useState<Record<number, number[]> | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [open, setOpen] = useState(false)
  const [errors, setErrors] = useState<string[]>([])
  const { show, dismiss } = useFlash()

  useEffect(() => {
    if (!open) return
    const heading = document.getElementById("staff-assignment-title")
    const form = document.getElementById("staff-assignment-form")
    if (!heading || !form) return
    const frame = window.requestAnimationFrame(() => {
      const headerHeight = 48
      const headingTop = heading.getBoundingClientRect().top + window.scrollY
      const maxScroll = document.documentElement.scrollHeight - window.innerHeight
      const shortfall = Math.ceil(headingTop - headerHeight - maxScroll)
      if (shortfall > 0) form.style.marginBottom = `${shortfall}px`
      if (typeof heading.scrollIntoView === "function") heading.scrollIntoView({ block: "start" })
    })
    return () => {
      window.cancelAnimationFrame(frame)
      form.style.marginBottom = ""
    }
  }, [open])

  function selectedIds(departmentId: number, saved: number[]) {
    return choice?.[departmentId] ?? saved
  }

  function toggleMember(departmentId: number, saved: number[], staffId: number) {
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
    setErrors([])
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
      setOpen(false)
      await queryClient.invalidateQueries({ queryKey: ["department-staff"] })
      show("所属職員を保存しました。", "create")
    } catch (error) {
      reportActionError(error, "所属職員を保存できませんでした。もう一度お試しください。", setErrors, show)
    } finally {
      setSubmitting(false)
    }
  }

  const cardClass = open ? "auth-form account-issue is-open" : "auth-form account-issue"
  const data = assignment.data
  const blocked = data !== undefined && user.role !== "admin" && data.departments.length === 0
  const closeButton = (
    <button
      className={toggleClass}
      type="button"
      aria-expanded={open}
      aria-controls="staff-assignment-form"
      onClick={() => setOpen(false)}
    >
      職員配属を閉じる
    </button>
  )

  return (
    <>
      {open ? null : (
        <div className="mt-7 flex justify-center">
          <button
            className={toggleClass}
            type="button"
            aria-expanded={false}
            aria-controls="staff-assignment-form"
            onClick={() => setOpen(true)}
          >
            ＋ 職員配属
          </button>
        </div>
      )}
      <div id="staff-assignment-form" className={cardClass} aria-labelledby="staff-assignment-title">
        <h2 id="staff-assignment-title" className="auth-form__heading account-issue__heading">
          職員配属
        </h2>
        {assignment.isPending ? <p className="auth-page__lead">読み込み中</p> : null}
        {!assignment.isPending && (assignment.isError || !data) ? (
          <p className="auth-page__lead">所属職員を読み込めませんでした。</p>
        ) : null}
        {data && !assignment.isError && blocked ? (
          <p className="auth-page__lead">所属する部署がありません。契約者がユーザー管理で部署を設定します。</p>
        ) : null}
        {data && !assignment.isError && !blocked ? (
          <form className="flex flex-col gap-4" onSubmit={(event) => void save(event)}>
            <ErrorList errors={errors} />
            <p className="auth-page__lead">職員名の追加と変更は、登録の職員で行います。</p>
            {data.departments.length === 0 ? <p className="auth-page__lead">部署はまだありません。</p> : null}
            {data.staff_members.length === 0 ? (
              <p className="auth-page__lead">
                {canMaintainMasters(user.role) ? "職員はまだありません。登録から職員を作ってください。" : "職員はまだありません。"}
              </p>
            ) : null}
            {data.departments.map((department) => (
              <fieldset className="movement-line" key={department.id}>
                <legend>{department.name}</legend>
                <div className="choice-list">
                  {data.staff_members.map((member) => (
                    <label key={member.id}>
                      <input
                        type="checkbox"
                        checked={selectedIds(department.id, department.staff_member_ids).includes(member.id)}
                        onChange={() => toggleMember(department.id, department.staff_member_ids, member.id)}
                      />
                      {member.name}
                    </label>
                  ))}
                </div>
              </fieldset>
            ))}
            <div className="flex flex-wrap items-center justify-center gap-3">
              <button className={buttonClass} type="submit" disabled={submitting || data.departments.length === 0}>
                所属職員を保存
              </button>
              {closeButton}
            </div>
          </form>
        ) : null}
        {open && !(data && !assignment.isError && !blocked) ? (
          <div className="flex justify-center">{closeButton}</div>
        ) : null}
      </div>
      <div className="mt-7 flex justify-center">{dashboard}</div>
    </>
  )
}
