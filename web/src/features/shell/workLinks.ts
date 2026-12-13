import type { ComponentType } from "react"
import type { CurrentUser } from "../../lib/api"
import { canMaintainMasters, canRecordInbound } from "../users/labels"
import { HistoryIcon, InboundIcon, OutboundIcon, RegisterIcon, StockIcon, UsersIcon } from "./icons"

export type WorkLink = {
  to: string
  label: string
  Icon: ComponentType
}

export function workLinks(role: CurrentUser["user"]["role"]): WorkLink[] {
  const links: WorkLink[] = []
  if (canRecordInbound(role)) links.push({ to: "/inbound", label: "入庫", Icon: InboundIcon })
  links.push({ to: "/outbound", label: "出庫", Icon: OutboundIcon })
  links.push({ to: "/stocks", label: "在庫", Icon: StockIcon })
  links.push({ to: "/history", label: "履歴", Icon: HistoryIcon })
  if (canMaintainMasters(role)) links.push({ to: "/masters", label: "登録", Icon: RegisterIcon })
  if (role === "admin") links.push({ to: "/accounts", label: "ユーザー管理", Icon: UsersIcon })
  return links
}
