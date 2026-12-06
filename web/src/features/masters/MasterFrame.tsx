import type { ReactNode } from "react"
import { useQuery } from "@tanstack/react-query"
import { Navigate } from "react-router"
import { api, type CurrentUser } from "../../lib/api"
import { canMaintainMasters } from "../users/labels"
import "../auth/auth.css"

export function MasterFrame({ children }: { children: (user: CurrentUser["user"]) => ReactNode }) {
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

  if (!canMaintainMasters(me.data.user.role)) {
    return <Navigate to="/home" replace />
  }

  return children(me.data.user)
}
